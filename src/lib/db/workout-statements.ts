import { upsertStatement, type SqlStatement } from "./sqlite"
import type { RelinkChange } from "../catalog"
import type { Workout } from "../../types"
import { workoutToRows } from "./rows"

/** Atualiza só o vínculo com o catálogo dos exercícios indicados. */
export function relinkStatements(changes: RelinkChange[]): SqlStatement[] {
    return changes.map((change) => ({
        sql: "UPDATE workout_exercises SET catalog_id = ?1 WHERE id = ?2",
        params: [change.catalogId, change.exerciseId],
    }))
}

/**
 * Grava um treino inteiro. Os exercícios e as séries antigos são apagados e
 * recriados, então a lista enviada substitui a anterior. Nunca REPLACE: ele
 * apagaria os filhos em cascata antes da hora.
 */
export function saveWorkoutStatements(workout: Workout): SqlStatement[] {
    const rows = workoutToRows(workout)

    return [
        upsertStatement("workouts", rows.workout),
        {
            sql: "DELETE FROM workout_exercises WHERE workout_id = ?1",
            params: [workout.id],
        },
        ...rows.exercises.map((row) =>
            upsertStatement("workout_exercises", row),
        ),
        ...rows.sets.map((row) => upsertStatement("workout_sets", row)),
    ]
}
