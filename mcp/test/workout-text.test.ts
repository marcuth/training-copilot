import assert from "node:assert/strict"
import { test } from "node:test"

import {
    parseDateText,
    parseWorkoutText,
    workoutInputFromText,
} from "../../src/lib/workout-text"
import { workoutSchema } from "../../src/schemas/workout"

const EXAMPLE = `Peck deck: 3 séries de 12 X 40kg
Remada máquina: 3 séries de 12 X 50kg
Mesa flexora: 2 séries de 12 X 26kg, 1 série de 8 x 26kg (falha)
Desenvolvimento: 2 séries 40kg X 12
Rosca alternada: 1 série de 10 x 8kg (unilateral), 1 série de 11 X 8kg
Cadeira extensora: 3 séries de 80kg X 12
Tríceps (unilateral): 2 séries de 5kg X 10
Prancha: 2 séries de 1m`

const set = (reps: number, weightKg: number, extra = {}) => ({
    reps,
    weightKg,
    ...extra,
})
const repeat = <T>(count: number, value: T): T[] =>
    Array.from({ length: count }, () => ({ ...value }))

test("interpreta o exemplo completo do usuário", () => {
    const parsed = parseWorkoutText(EXAMPLE, "2026-03-02")

    assert.deepEqual(parsed.unparsed, [])
    assert.deepEqual(
        parsed.exercises.map((exercise) => exercise.name),
        [
            "Peck deck",
            "Remada máquina",
            "Mesa flexora",
            "Desenvolvimento",
            "Rosca alternada",
            "Cadeira extensora",
            "Tríceps",
            "Prancha",
        ],
    )

    const [peck, remada, mesa, desenv, rosca, cadeira, triceps, prancha] =
        parsed.exercises.map((exercise) => exercise.sets)

    assert.deepEqual(peck, repeat(3, set(12, 40)))
    assert.deepEqual(remada, repeat(3, set(12, 50)))
    assert.deepEqual(mesa, [
        ...repeat(2, set(12, 26)),
        set(8, 26, { toFailure: true }),
    ])
    // formato misto: "2 séries 40kg X 12" (carga antes das repetições)
    assert.deepEqual(desenv, repeat(2, set(12, 40)))
    // "(unilateral)" vale só para a série em que aparece
    assert.deepEqual(rosca, [set(10, 8, { unilateral: true }), set(11, 8)])
    assert.deepEqual(cadeira, repeat(3, set(12, 80)))
    // "(unilateral)" no nome vale para todas as séries e sai do nome
    assert.deepEqual(triceps, repeat(2, set(10, 5, { unilateral: true })))
    // "1m" é duração (60 s), sem repetições nem carga
    assert.deepEqual(
        prancha,
        repeat(2, { reps: undefined, weightKg: 0, durationSeconds: 60 }),
    )
})

test("o resultado do exemplo é aceito pelo schema do treino", () => {
    const { input, unparsed } = workoutInputFromText(EXAMPLE, {}, "2026-03-02")
    assert.deepEqual(unparsed, [])
    assert.equal(input.performedAt, "2026-03-02")
    assert.equal(input.name, "Treino de 02/03/2026")
    assert.equal(input.exercises.length, 8)
    const result = workoutSchema.safeParse(input)
    assert.ok(result.success, JSON.stringify(result.error?.issues))
})

test("aceita formatos alternativos de séries, cargas e tempos", () => {
    const parsed = parseWorkoutText(
        [
            "- Supino: 12x40kg, 10x45kg, 8 x 50 kg",
            "* Agachamento 4x8 100kg",
            "3) Rosca: 3 séries de 7,5kg x 10",
            "Remada: 3 series de 10 reps com 30 kg",
            "Abdominal: 3 séries de 20",
            "Prancha lateral: 2 séries de 45s, 1 série de 1m30",
            "Prancha: 1 série de 2 min (unilateral, falha)",
        ].join("\n"),
    )

    assert.deepEqual(parsed.unparsed, [])
    const byName = Object.fromEntries(
        parsed.exercises.map((exercise) => [exercise.name, exercise.sets]),
    )
    assert.deepEqual(byName["Supino"], [set(12, 40), set(10, 45), set(8, 50)])
    assert.deepEqual(byName["Agachamento"], repeat(4, set(8, 100)))
    assert.deepEqual(byName["Rosca"], repeat(3, set(10, 7.5)))
    assert.deepEqual(byName["Remada"], repeat(3, set(10, 30)))
    // sem carga: peso do corpo
    assert.deepEqual(byName["Abdominal"], repeat(3, set(20, 0)))
    const lateral = byName["Prancha lateral"]
    assert.deepEqual(
        lateral.map((item) => item.durationSeconds),
        [45, 45, 90],
    )
    assert.deepEqual(byName["Prancha"], [
        {
            reps: undefined,
            weightKg: 0,
            durationSeconds: 120,
            toFailure: true,
            unilateral: true,
        },
    ])
})

test("guarda marcas desconhecidas como observação do exercício", () => {
    const [exercise] = parseWorkoutText(
        "Crucifixo: 3 séries de 12 x 10kg (drop set, falha)",
    ).exercises
    assert.equal(exercise.notes, "drop set")
    assert.equal(
        exercise.sets.every((item) => item.toFailure),
        true,
    )
})

test("lê nome, data, duração e observações do cabeçalho", () => {
    const parsed = parseWorkoutText(
        [
            "Treino A - Peito",
            "Data: 05/03/2026",
            "Duração: 55 min",
            "Obs: dormi mal",
            "Supino: 3 séries de 10 x 60kg",
        ].join("\n"),
        "2026-03-10",
    )
    assert.equal(parsed.name, "Treino A - Peito")
    assert.equal(parsed.performedAt, "2026-03-05")
    assert.equal(parsed.durationMinutes, 55)
    assert.equal(parsed.notes, "dormi mal")
    assert.equal(parsed.exercises.length, 1)

    const { input } = workoutInputFromText(
        "Supino: 3 séries de 10 x 60kg",
        { name: "Peito", performedAt: "2026-01-01" },
        "2026-03-10",
    )
    assert.equal(input.name, "Peito")
    assert.equal(input.performedAt, "2026-01-01")
})

test("interpreta datas em vários formatos e rejeita inválidas", () => {
    assert.equal(parseDateText("2026-03-05"), "2026-03-05")
    assert.equal(parseDateText("5/3/2026"), "2026-03-05")
    assert.equal(parseDateText("05/03/26"), "2026-03-05")
    assert.equal(parseDateText("05/03", "2027-01-01"), "2027-03-05")
    assert.equal(parseDateText("31/02/2026"), undefined)
    assert.equal(parseDateText("ontem"), undefined)
})

test("não descarta linhas sem sentido em silêncio", () => {
    const parsed = parseWorkoutText(
        [
            "Supino: 3 séries de 10 x 60kg",
            "Isso não é um exercício",
            "Remada: 3 séries de quarenta",
            "Leg press: 2 séries de 10 x 100kg, banana",
            "Crucifixo: 3 séries de 12 x 10kg",
            "Data: ontem",
        ].join("\n"),
    )

    assert.deepEqual(
        parsed.exercises.map((exercise) => exercise.name),
        ["Supino", "Crucifixo"],
    )
    assert.deepEqual(
        parsed.unparsed.map((item) => item.line),
        [2, 3, 4, 6],
    )
    assert.match(parsed.unparsed[2].reason, /banana/)
    assert.equal(parsed.unparsed[0].text, "Isso não é um exercício")
})
