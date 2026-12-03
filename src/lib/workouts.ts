import type {
    CatalogExercise,
    Workout,
    WorkoutExercise,
    WorkoutSet,
} from "../types"
import type { WorkoutInput } from "../schemas/workout"

// Cálculos sobre o histórico. Não dependem do Tauri: o servidor MCP usa o mesmo código.

export function todayDate(now = new Date()): string {
    const month = String(now.getMonth() + 1).padStart(2, "0")
    const day = String(now.getDate()).padStart(2, "0")
    return `${now.getFullYear()}-${month}-${day}`
}

export function formatDate(date: string): string {
    const [year, month, day] = date.split("-")
    return `${day}/${month}/${year}`
}

export function normalizeName(name: string): string {
    return name.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase()
}

export function formatKg(value: number): string {
    return Number.isInteger(value)
        ? String(value)
        : value.toFixed(2).replace(/\.?0+$/, "")
}

export function setVolume(set: WorkoutSet): number {
    return (set.reps ?? 0) * set.weightKg
}

export function formatDuration(seconds: number): string {
    const minutes = Math.floor(seconds / 60)
    const rest = seconds % 60
    if (minutes === 0) return `${rest} s`
    return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`
}

/** Texto curto de uma série: "12 × 40 kg", "1 min", "10 × 8 kg (unilateral)". */
export function describeSet(set: WorkoutSet): string {
    const load = set.weightKg > 0 ? `${formatKg(set.weightKg)} kg` : null
    const parts: string[] = []

    if (set.reps !== undefined) {
        parts.push(`${set.reps} × ${load ?? "peso do corpo"}`)
    }
    if (set.durationSeconds !== undefined) {
        const time = formatDuration(set.durationSeconds)
        parts.push(set.reps === undefined && load ? `${time} × ${load}` : time)
    }

    const marks = [
        set.toFailure ? "falha" : null,
        set.unilateral ? "unilateral" : null,
    ].filter(Boolean)

    return marks.length
        ? `${parts.join(" · ")} (${marks.join(", ")})`
        : parts.join(" · ")
}

export function exerciseVolume(exercise: WorkoutExercise): number {
    return exercise.sets.reduce((total, set) => total + setVolume(set), 0)
}

export function workoutVolume(workout: Workout): number {
    return workout.exercises.reduce(
        (total, exercise) => total + exerciseVolume(exercise),
        0,
    )
}

export function workoutSetCount(workout: Workout): number {
    return workout.exercises.reduce(
        (total, exercise) => total + exercise.sets.length,
        0,
    )
}

/** Carga máxima estimada para 1 repetição (fórmula de Epley). */
export function estimatedOneRepMax(set: WorkoutSet): number {
    if (set.weightKg <= 0 || set.reps === undefined) return 0
    return set.reps === 1 ? set.weightKg : set.weightKg * (1 + set.reps / 30)
}

/** Do treino mais recente para o mais antigo. */
export function sortNewestFirst(workouts: Workout[]): Workout[] {
    return [...workouts].sort(
        (a, b) =>
            b.performedAt.localeCompare(a.performedAt) ||
            b.createdAt.localeCompare(a.createdAt),
    )
}

export interface ExerciseSummary {
    name: string
    sessions: number
    totalSets: number
    totalVolume: number
    maxWeightKg: number
    bestEstimatedOneRepMax: number
    lastPerformedAt: string
}

/** Resumo por exercício; nomes que só diferem em maiúsculas ou acentos são o mesmo exercício. */
export function summarizeExercises(workouts: Workout[]): ExerciseSummary[] {
    const summaries = new Map<string, ExerciseSummary>()

    for (const workout of sortNewestFirst(workouts)) {
        for (const exercise of workout.exercises) {
            const key = normalizeName(exercise.name)
            const summary = summaries.get(key) ?? {
                name: exercise.name,
                sessions: 0,
                totalSets: 0,
                totalVolume: 0,
                maxWeightKg: 0,
                bestEstimatedOneRepMax: 0,
                lastPerformedAt: workout.performedAt,
            }
            summary.sessions += 1
            summary.totalSets += exercise.sets.length
            summary.totalVolume += exerciseVolume(exercise)
            for (const set of exercise.sets) {
                summary.maxWeightKg = Math.max(
                    summary.maxWeightKg,
                    set.weightKg,
                )
                summary.bestEstimatedOneRepMax = Math.max(
                    summary.bestEstimatedOneRepMax,
                    estimatedOneRepMax(set),
                )
            }
            summaries.set(key, summary)
        }
    }

    return [...summaries.values()].sort((a, b) =>
        a.name.localeCompare(b.name, "pt-BR"),
    )
}

export interface ExerciseSession {
    workoutId: string
    workoutName: string
    performedAt: string
    sets: WorkoutSet[]
}

/** Todas as vezes em que o exercício foi feito, da mais recente para a mais antiga. */
export function exerciseHistory(
    workouts: Workout[],
    name: string,
): ExerciseSession[] {
    const key = normalizeName(name)
    return sortNewestFirst(workouts).flatMap((workout) =>
        workout.exercises
            .filter((exercise) => normalizeName(exercise.name) === key)
            .map((exercise) => ({
                workoutId: workout.id,
                workoutName: workout.name,
                performedAt: workout.performedAt,
                sets: exercise.sets,
            })),
    )
}

export interface WorkoutStats {
    totalWorkouts: number
    totalSets: number
    totalVolume: number
    workoutsLast7Days: number
    workoutsLast30Days: number
    firstWorkoutAt?: string
    lastWorkoutAt?: string
}

function daysBetween(from: string, to: string): number {
    return Math.floor((Date.parse(to) - Date.parse(from)) / 86_400_000)
}

export function computeStats(
    workouts: Workout[],
    today = todayDate(),
): WorkoutStats {
    const sorted = sortNewestFirst(workouts)
    const within = (days: number): number =>
        workouts.filter((workout) => {
            const age = daysBetween(workout.performedAt, today)
            return age >= 0 && age < days
        }).length

    return {
        totalWorkouts: workouts.length,
        totalSets: workouts.reduce(
            (total, workout) => total + workoutSetCount(workout),
            0,
        ),
        totalVolume: workouts.reduce(
            (total, workout) => total + workoutVolume(workout),
            0,
        ),
        workoutsLast7Days: within(7),
        workoutsLast30Days: within(30),
        firstWorkoutAt: sorted[sorted.length - 1]?.performedAt,
        lastWorkoutAt: sorted[0]?.performedAt,
    }
}

/** Texto compacto de um treino, usado no prompt da IA. */
export function describeWorkout(workout: Workout): string {
    const lines = workout.exercises.map((exercise) => {
        const sets = exercise.sets.map(describeSet).join("; ")
        return `  - ${exercise.name}: ${sets}${exercise.notes ? ` (${exercise.notes})` : ""}`
    })
    const meta = [
        workout.durationMinutes ? `${workout.durationMinutes} min` : null,
        `volume ${formatKg(Math.round(workoutVolume(workout)))} kg`,
    ]
        .filter(Boolean)
        .join(", ")

    return [
        `${workout.performedAt} — ${workout.name} (${meta})`,
        ...lines,
        ...(workout.notes ? [`  Notas: ${workout.notes}`] : []),
    ].join("\n")
}

// ─── Criação a partir do formulário / MCP ────────────────────────────────────

function clean(value: string | undefined): string | undefined {
    return value?.trim() || undefined
}

/** Exercício do catálogo com este nome (sem acento nem maiúsculas), se houver. */
export function findCatalogExercise(
    catalog: CatalogExercise[],
    name: string,
): CatalogExercise | undefined {
    const key = normalizeName(name).replace(/\s+/g, " ")
    return catalog.find(
        (exercise) => normalizeName(exercise.name).replace(/\s+/g, " ") === key,
    )
}

/**
 * Cria um treino a partir de dados validados; `base` mantém id e criação ao editar.
 * Cada exercício é vinculado ao do catálogo que tem o mesmo nome.
 */
export function workoutFromInput(
    input: WorkoutInput,
    base?: Pick<Workout, "id" | "createdAt">,
    catalog: CatalogExercise[] = [],
): Workout {
    const timestamp = new Date().toISOString()

    return {
        id: base?.id ?? crypto.randomUUID(),
        createdAt: base?.createdAt ?? timestamp,
        updatedAt: timestamp,
        name: input.name.trim(),
        performedAt: input.performedAt,
        durationMinutes: input.durationMinutes,
        notes: clean(input.notes),
        exercises: input.exercises.map((exercise) => ({
            id: crypto.randomUUID(),
            name: exercise.name.trim(),
            catalogId: findCatalogExercise(catalog, exercise.name)?.id,
            notes: clean(exercise.notes),
            sets: exercise.sets.map((set) => ({
                id: crypto.randomUUID(),
                reps: set.reps,
                weightKg: set.weightKg,
                durationSeconds: set.durationSeconds,
                toFailure: set.toFailure || undefined,
                unilateral: set.unilateral || undefined,
            })),
        })),
    }
}

/** Dados editáveis de um treino, no formato do formulário. */
export function workoutToInput(workout: Workout): WorkoutInput {
    return {
        name: workout.name,
        performedAt: workout.performedAt,
        durationMinutes: workout.durationMinutes,
        notes: workout.notes,
        exercises: workout.exercises.map((exercise) => ({
            name: exercise.name,
            notes: exercise.notes,
            sets: exercise.sets.map((set) => ({
                reps: set.reps,
                weightKg: set.weightKg,
                durationSeconds: set.durationSeconds,
                toFailure: set.toFailure,
                unilateral: set.unilateral,
            })),
        })),
    }
}
