import type { WorkoutInput } from "../schemas/workout"
import { formatDate, todayDate } from "./workouts"

// Interpreta um treino escrito em texto livre, uma linha por exercício:
//
//   Peck deck: 3 séries de 12 X 40kg
//   Mesa flexora: 2 séries de 12 X 26kg, 1 série de 8 x 26kg (falha)
//   Desenvolvimento: 2 séries 40kg X 12
//   Tríceps (unilateral): 2 séries de 5kg X 10
//   Prancha: 2 séries de 1m
//
// Não depende do Tauri: o app (chat e formulário) e o servidor MCP usam o mesmo código.

export interface UnparsedLine {
    /** Número da linha no texto, começando em 1 */
    line: number
    text: string
    reason: string
}

export interface ParsedWorkoutText {
    name?: string
    performedAt?: string
    durationMinutes?: number
    notes?: string
    exercises: WorkoutInput["exercises"]
    /** Linhas (ou trechos) que não foram entendidos e ficaram de fora */
    unparsed: UnparsedLine[]
}

type ParsedSet = WorkoutInput["exercises"][number]["sets"][number]

const BULLET = /^\s*(?:[-*•–—]|\d+[.)])\s+/
const NUMBER = String.raw`\d+(?:[.,]\d+)?`

function toNumber(value: string): number {
    return Number(value.replace(",", "."))
}

function strip(text: string): string {
    return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
}

/** Aceita AAAA-MM-DD, DD/MM/AAAA e DD/MM (ano atual). */
export function parseDateText(
    text: string,
    today = todayDate(),
): string | undefined {
    const value = text.trim()
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
    const br = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/.exec(value)

    let year: string
    let month: string
    let day: string
    if (iso) {
        ;[, year, month, day] = iso
    } else if (br) {
        day = br[1]
        month = br[2]
        const rawYear = br[3] ?? today.slice(0, 4)
        year = rawYear.length === 2 ? `20${rawYear}` : rawYear
    } else {
        return undefined
    }

    const result = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`
    const date = new Date(`${result}T00:00:00Z`)
    return Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== result
        ? undefined
        : result
}

interface Markers {
    toFailure: boolean
    unilateral: boolean
    /** Parênteses que não são marcas conhecidas, ex.: "(drop set)" */
    notes: string[]
}

/** Tira os "(...)" do texto e classifica o conteúdo de cada um. */
function extractMarkers(text: string): { text: string; markers: Markers } {
    const markers: Markers = { toFailure: false, unilateral: false, notes: [] }

    const without = text.replace(/\(([^)]*)\)/g, (_, inner: string) => {
        for (const part of inner.split(/[,;/\uE000]/)) {
            const word = strip(part).trim()
            if (!word) continue
            if (/\bfalha\b|\bfailure\b/.test(word)) markers.toFailure = true
            else if (/\bunilateral\b|\bunilat\b/.test(word)) {
                markers.unilateral = true
            } else markers.notes.push(part.trim())
        }
        return " "
    })

    return { text: without.replace(/\s+/g, " ").trim(), markers }
}

function takeDuration(text: string): { text: string; seconds?: number } {
    // 1m30, 1m30s, 1min 30s
    const compound = new RegExp(
        String.raw`\b(\d+)\s*(?:min(?:utos?)?|m)\s*(\d{1,2})\s*(?:seg(?:undos?)?|s)?\b`,
        "i",
    ).exec(text)
    if (compound) {
        return {
            text: text.replace(compound[0], " "),
            seconds: Number(compound[1]) * 60 + Number(compound[2]),
        }
    }

    const single = new RegExp(
        String.raw`(${NUMBER})\s*(min(?:utos?)?|m|seg(?:undos?)?|s)\b`,
        "i",
    ).exec(text)
    if (!single) return { text }

    const seconds = /^m/i.test(single[2])
        ? toNumber(single[1]) * 60
        : toNumber(single[1])
    return {
        text: text.replace(single[0], " "),
        seconds: Math.round(seconds),
    }
}

interface ParsedSegment {
    count: number
    set: ParsedSet
    notes: string[]
}

/** Um trecho como "3 séries de 12 X 40kg", "1 série de 8 x 26kg (falha)" ou "2 séries de 1m". */
function parseSegment(raw: string, inherited: Markers): ParsedSegment | string {
    const { text: cleaned, markers } = extractMarkers(raw)
    let text = cleaned

    let count = 1
    let explicitCount = false
    const series = /^(\d+)\s*s[eé]ries?\b\s*(?:de\b)?/i.exec(text)
    if (series) {
        count = Number(series[1])
        explicitCount = true
        text = text.slice(series[0].length)
    }

    let weightKg = 0
    let hasWeight = false
    const weight = new RegExp(String.raw`(${NUMBER})\s*kgs?\b`, "i").exec(text)
    if (weight) {
        weightKg = toNumber(weight[1])
        hasWeight = true
        text = text.replace(weight[0], " ")
    }

    const duration = takeDuration(text)
    text = duration.text

    // sobram só o número de repetições, "x", "de", "reps"...
    text = text
        .replace(/\b(?:reps?|repeticoes|repetições|vezes|com|de|cada)\b/gi, " ")
        .replace(/[@:]/g, " ")
        .replace(/\s+/g, " ")
        .trim()

    let reps: number | undefined
    const timesReps = /^(\d+)\s*[x×]\s*(\d+)$/i.exec(text)
    if (timesReps && !explicitCount) {
        // "3x12": séries x repetições
        count = Number(timesReps[1])
        reps = Number(timesReps[2])
    } else {
        const numbers = text.match(/\d+/g) ?? []
        const leftover = text.replace(/\d+|[x×]/gi, "").trim()
        if (numbers.length > 1 || leftover) {
            return "não entendi esse trecho"
        }
        if (numbers.length === 1) reps = Number(numbers[0])
    }

    if (reps === undefined && duration.seconds === undefined) {
        return explicitCount && hasWeight
            ? "faltam as repetições"
            : "faltam repetições ou duração"
    }
    if (count < 1 || count > 100) return "número de séries inválido"
    if (reps !== undefined && (reps < 1 || reps > 1000)) {
        return "número de repetições inválido"
    }

    const set: ParsedSet = { reps, weightKg }
    if (duration.seconds !== undefined) set.durationSeconds = duration.seconds
    if (markers.toFailure || inherited.toFailure) set.toFailure = true
    if (markers.unilateral || inherited.unilateral) set.unilateral = true

    return { count, set, notes: [...markers.notes] }
}

/** Divide em trechos por vírgula/;, mas mantém "7,5kg" inteiro. */
function splitSegments(text: string): string[] {
    // vírgulas dentro de parênteses, como "(falha, drop set)", não separam trechos
    const protectedText = text.replace(/\([^)]*\)/g, (group) =>
        group.replace(/,/g, "\uE000"),
    )

    return protectedText
        .split(/;|,\s+|,(?=\D)/)
        .map((part) => part.trim())
        .filter(Boolean)
}

type Metadata =
    | { key: "name"; value: string }
    | { key: "date"; value: string }
    | { key: "duration"; value: number }
    | { key: "notes"; value: string }
    | { key: "invalid"; reason: string }

function parseMetadata(line: string, today: string): Metadata | null {
    const match = /^([^:]{2,20}):\s*(.*)$/.exec(line)
    if (!match) return null
    const key = strip(match[1]).trim()
    const value = match[2].trim()

    if (/^(treino|nome)$/.test(key) && value) return { key: "name", value }
    if (/^(data|date|dia)$/.test(key)) {
        const date = parseDateText(value, today)
        return date
            ? { key: "date", value: date }
            : { key: "invalid", reason: "data inválida" }
    }
    if (/^(duracao|tempo total)$/.test(key)) {
        const minutes = /^(\d+)\s*(?:min(?:utos?)?|m)?$/i.exec(value)
        return minutes && Number(minutes[1]) > 0
            ? { key: "duration", value: Number(minutes[1]) }
            : { key: "invalid", reason: "duração inválida (use minutos)" }
    }
    if (/^(obs|observacao|observacoes|nota|notas)$/.test(key) && value) {
        return { key: "notes", value }
    }
    return null
}

/** Separa o nome do exercício dos trechos, com ou sem ":". */
function splitExercise(
    line: string,
): { name: string; rest: string } | undefined {
    const colon = line.indexOf(":")
    if (colon > 0) {
        return { name: line.slice(0, colon), rest: line.slice(colon + 1) }
    }
    // "Supino 3x10 60kg": o nome vai até o primeiro número
    const firstDigit = line.search(/\d/)
    if (firstDigit > 0) {
        return { name: line.slice(0, firstDigit), rest: line.slice(firstDigit) }
    }
    return undefined
}

export function parseWorkoutText(
    text: string,
    today = todayDate(),
): ParsedWorkoutText {
    const result: ParsedWorkoutText = { exercises: [], unparsed: [] }
    const notes: string[] = []

    text.split(/\r?\n/).forEach((original, index) => {
        const lineNumber = index + 1
        const line = original.replace(BULLET, "").trim()
        if (!line) return

        const fail = (reason: string): void => {
            result.unparsed.push({
                line: lineNumber,
                text: original.trim(),
                reason,
            })
        }

        const metadata = parseMetadata(line, today)
        if (metadata) {
            if (metadata.key === "invalid") fail(metadata.reason)
            else if (metadata.key === "name") result.name = metadata.value
            else if (metadata.key === "date")
                result.performedAt = metadata.value
            else if (metadata.key === "duration") {
                result.durationMinutes = metadata.value
            } else notes.push(metadata.value)
            return
        }

        // Linha sem ":" e sem números, antes dos exercícios: nome do treino
        if (
            !/[\d:]/.test(line) &&
            result.exercises.length === 0 &&
            !result.name
        ) {
            result.name = line.replace(/[-–—\s]+$/, "")
            return
        }

        const parts = splitExercise(line)
        if (!parts)
            return fail("não parece um exercício (falta o nome ou as séries)")

        const { text: nameText, markers: inherited } = extractMarkers(
            parts.name,
        )
        const name = nameText.replace(/[-–—\s]+$/, "").trim()
        if (!name) return fail("falta o nome do exercício")

        const sets: ParsedSet[] = []
        const exerciseNotes = [...inherited.notes]
        const errors: string[] = []

        for (const segment of splitSegments(parts.rest)) {
            const parsed = parseSegment(segment, inherited)
            if (typeof parsed === "string") {
                errors.push(`"${segment}": ${parsed}`)
                continue
            }
            for (let i = 0; i < parsed.count; i++) sets.push({ ...parsed.set })
            exerciseNotes.push(...parsed.notes)
        }

        if (errors.length > 0) return fail(errors.join("; "))
        if (sets.length === 0) return fail("nenhuma série encontrada")

        result.exercises.push({
            name,
            notes: exerciseNotes.length ? exerciseNotes.join("; ") : undefined,
            sets,
        })
    })

    if (notes.length) result.notes = notes.join("\n")
    return result
}

export interface TextWorkoutOverrides {
    name?: string
    performedAt?: string
    durationMinutes?: number
    notes?: string
}

/** Texto -> dados prontos para gravar. Os valores informados valem mais que os do texto. */
export function workoutInputFromText(
    text: string,
    overrides: TextWorkoutOverrides = {},
    today = todayDate(),
): { input: WorkoutInput; unparsed: UnparsedLine[] } {
    const parsed = parseWorkoutText(text, today)
    const performedAt = overrides.performedAt ?? parsed.performedAt ?? today

    return {
        input: {
            name:
                overrides.name?.trim() ||
                parsed.name ||
                `Treino de ${formatDate(performedAt)}`,
            performedAt,
            durationMinutes:
                overrides.durationMinutes ?? parsed.durationMinutes,
            notes: overrides.notes ?? parsed.notes,
            exercises: parsed.exercises,
        },
        unparsed: parsed.unparsed,
    }
}
