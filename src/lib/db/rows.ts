// Mapeamento entre linhas do SQLite e os objetos do app. Não depende do Tauri:
// o servidor MCP (mcp/) usa o mesmo código.
import type {
    AiProvider,
    BodyWeightEntry,
    CatalogExercise,
    ChatMessage,
    ChatSession,
    FoodEntry,
    Workout,
    WorkoutExercise,
    WorkoutSet,
} from "../../types"
import type { SqlRow, SqlValue } from "./sqlite"

export function text(value: unknown): string | undefined {
    return typeof value === "string" ? value : undefined
}

export function requiredText(value: unknown): string {
    return typeof value === "string" ? value : ""
}

function optional<T extends string | number>(value: T | undefined): T | null {
    return value ?? null
}

function optionalNumber(value: unknown): number | undefined {
    return typeof value === "number" ? value : undefined
}

export function bodyWeightToRow(
    entry: BodyWeightEntry,
): Record<string, SqlValue> {
    return {
        id: entry.id,
        date: entry.date,
        weight_kg: entry.weightKg,
        created_at: entry.createdAt,
        updated_at: entry.updatedAt,
    }
}

export function rowToBodyWeight(row: SqlRow): BodyWeightEntry {
    return {
        id: requiredText(row.id),
        date: requiredText(row.date),
        weightKg: Number(row.weight_kg),
        createdAt: requiredText(row.created_at),
        updatedAt: requiredText(row.updated_at),
    }
}

export function foodEntryToRow(entry: FoodEntry): Record<string, SqlValue> {
    return {
        id: entry.id,
        description: entry.description,
        recorded_at: entry.recordedAt,
        created_at: entry.createdAt,
        updated_at: entry.updatedAt,
    }
}

export function rowToFoodEntry(row: SqlRow): FoodEntry {
    return {
        id: requiredText(row.id),
        description: requiredText(row.description),
        recordedAt: requiredText(row.recorded_at),
        createdAt: requiredText(row.created_at),
        updatedAt: requiredText(row.updated_at),
    }
}

// ─── Treinos ─────────────────────────────────────────────────────────────────

export interface WorkoutRows {
    workout: Record<string, SqlValue>
    exercises: Record<string, SqlValue>[]
    sets: Record<string, SqlValue>[]
}

export function workoutToRows(workout: Workout): WorkoutRows {
    const exercises: Record<string, SqlValue>[] = []
    const sets: Record<string, SqlValue>[] = []

    workout.exercises.forEach((exercise, exerciseIndex) => {
        exercises.push({
            id: exercise.id,
            workout_id: workout.id,
            name: exercise.name,
            notes: optional(exercise.notes),
            position: exerciseIndex,
            catalog_id: optional(exercise.catalogId),
        })
        exercise.sets.forEach((set, setIndex) => {
            sets.push({
                id: set.id,
                exercise_id: exercise.id,
                reps: optional(set.reps),
                weight_kg: set.weightKg,
                duration_seconds: optional(set.durationSeconds),
                to_failure: set.toFailure ? 1 : 0,
                unilateral: set.unilateral ? 1 : 0,
                position: setIndex,
            })
        })
    })

    return {
        workout: {
            id: workout.id,
            name: workout.name,
            performed_at: workout.performedAt,
            duration_minutes: optional(workout.durationMinutes),
            notes: optional(workout.notes),
            created_at: workout.createdAt,
            updated_at: workout.updatedAt,
        },
        exercises,
        sets,
    }
}

function rowToSet(row: SqlRow): WorkoutSet {
    return {
        id: requiredText(row.id),
        reps: optionalNumber(row.reps),
        weightKg: Number(row.weight_kg),
        durationSeconds: optionalNumber(row.duration_seconds),
        toFailure: Number(row.to_failure) === 1 ? true : undefined,
        unilateral: Number(row.unilateral) === 1 ? true : undefined,
    }
}

/** Monta os treinos (com exercícios e séries, em ordem) a partir das três tabelas. */
export function assembleWorkouts(
    workoutRows: SqlRow[],
    exerciseRows: SqlRow[],
    setRows: SqlRow[],
): Workout[] {
    const setsByExercise = new Map<string, SqlRow[]>()
    for (const row of setRows) {
        const key = requiredText(row.exercise_id)
        setsByExercise.set(key, [...(setsByExercise.get(key) ?? []), row])
    }

    const exercisesByWorkout = new Map<string, SqlRow[]>()
    for (const row of exerciseRows) {
        const key = requiredText(row.workout_id)
        exercisesByWorkout.set(key, [
            ...(exercisesByWorkout.get(key) ?? []),
            row,
        ])
    }

    const byPosition = (a: SqlRow, b: SqlRow): number =>
        Number(a.position) - Number(b.position)

    return workoutRows.map((row) => {
        const id = requiredText(row.id)
        const exercises: WorkoutExercise[] = (exercisesByWorkout.get(id) ?? [])
            .sort(byPosition)
            .map((exerciseRow) => ({
                id: requiredText(exerciseRow.id),
                name: requiredText(exerciseRow.name),
                notes: text(exerciseRow.notes),
                catalogId: text(exerciseRow.catalog_id),
                sets: (setsByExercise.get(requiredText(exerciseRow.id)) ?? [])
                    .sort(byPosition)
                    .map(rowToSet),
            }))

        return {
            id,
            name: requiredText(row.name),
            performedAt: requiredText(row.performed_at),
            durationMinutes: optionalNumber(row.duration_minutes),
            notes: text(row.notes),
            exercises,
            createdAt: requiredText(row.created_at),
            updatedAt: requiredText(row.updated_at),
        }
    })
}

// ─── Catálogo de exercícios ─────────────────────────────────────────────────

export function catalogToRow(
    exercise: CatalogExercise,
    key: string,
): Record<string, SqlValue> {
    return {
        id: exercise.id,
        name: exercise.name,
        name_key: key,
        muscle_group: exercise.muscleGroup,
        equipment: optional(exercise.equipment),
        notes: optional(exercise.notes),
        created_at: exercise.createdAt,
        updated_at: exercise.updatedAt,
    }
}

export function rowToCatalog(row: SqlRow): CatalogExercise {
    return {
        id: requiredText(row.id),
        name: requiredText(row.name),
        muscleGroup: requiredText(row.muscle_group),
        equipment: text(row.equipment),
        notes: text(row.notes),
        createdAt: requiredText(row.created_at),
        updatedAt: requiredText(row.updated_at),
    }
}

// ─── Provedores e chat ───────────────────────────────────────────────────────

export function providerToRow(provider: AiProvider): Record<string, SqlValue> {
    return {
        id: provider.id,
        name: provider.name,
        base_url: provider.baseUrl,
        api_key: optional(provider.apiKey),
        default_model: provider.defaultModel,
        is_default: provider.isDefault ? 1 : 0,
        created_at: provider.createdAt,
        updated_at: provider.updatedAt,
    }
}

export function rowToProvider(row: SqlRow): AiProvider {
    return {
        id: requiredText(row.id),
        name: requiredText(row.name),
        baseUrl: requiredText(row.base_url),
        apiKey: text(row.api_key),
        defaultModel: requiredText(row.default_model),
        isDefault: Number(row.is_default) === 1,
        createdAt: requiredText(row.created_at),
        updatedAt: requiredText(row.updated_at),
    }
}

export function sessionToRow(session: ChatSession): Record<string, SqlValue> {
    return {
        id: session.id,
        title: session.title,
        created_at: session.createdAt,
        updated_at: session.updatedAt,
    }
}

export function rowToSession(row: SqlRow): ChatSession {
    return {
        id: requiredText(row.id),
        title: requiredText(row.title),
        createdAt: requiredText(row.created_at),
        updatedAt: requiredText(row.updated_at),
        messages: [],
    }
}

export function messageToRow(message: ChatMessage): Record<string, SqlValue> {
    return {
        id: message.id,
        session_id: message.sessionId,
        role: message.role,
        content: message.content,
        context_used: optional(message.contextUsed),
        model_used: optional(message.modelUsed),
        created_at: message.createdAt,
    }
}

export function rowToMessage(row: SqlRow): ChatMessage {
    return {
        id: requiredText(row.id),
        sessionId: requiredText(row.session_id),
        role: requiredText(row.role) as ChatMessage["role"],
        content: requiredText(row.content),
        contextUsed: text(row.context_used),
        modelUsed: text(row.model_used),
        createdAt: requiredText(row.created_at),
    }
}
