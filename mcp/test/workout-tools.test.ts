import assert from "node:assert/strict"
import { test } from "node:test"

import {
    WORKOUT_TOOLS,
    prepareWorkoutTool,
} from "../../src/lib/ai/workout-tools"
import type { WorkoutInput } from "../../src/schemas/workout"
import { workoutFromInput } from "../../src/lib/workouts"
import type { Workout } from "../../src/types"

// Ferramentas que o Copilot (chat) oferece ao modelo para registrar treinos.

function fakeStore() {
    const saved: WorkoutInput[] = []
    const addWorkout = (input: WorkoutInput): Workout => {
        saved.push(input)
        return workoutFromInput(input)
    }
    return { saved, addWorkout }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Result = any

const call = (
    addWorkout: (input: WorkoutInput) => Workout,
    name: string,
    args: unknown,
): Result =>
    JSON.parse(prepareWorkoutTool(addWorkout, name, JSON.stringify(args)).run())

test("expõe as duas ferramentas com schema JSON válido", () => {
    assert.deepEqual(
        WORKOUT_TOOLS.map((tool) =>
            tool.type === "function" ? tool.function.name : "",
        ),
        ["log_workout_from_text", "log_workout"],
    )
    for (const tool of WORKOUT_TOOLS) {
        if (tool.type !== "function") continue
        const parameters = tool.function.parameters as Result
        assert.equal(parameters.type, "object")
        assert.equal("$schema" in parameters, false)
    }
    const structured = WORKOUT_TOOLS[1]
    assert.ok(
        structured.type === "function" &&
            "exercises" in
                (structured.function.parameters as Result).properties,
    )
})

test("registra o texto colado pelo usuário", () => {
    const { saved, addWorkout } = fakeStore()
    const result = call(addWorkout, "log_workout_from_text", {
        text: "Peck deck: 3 séries de 12 X 40kg\nMesa flexora: 2 séries de 12 X 26kg, 1 série de 8 x 26kg (falha)\nPrancha: 2 séries de 1m",
        performedAt: "2026-03-02",
    })

    assert.equal(result.ok, true)
    assert.equal(result.performedAt, "2026-03-02")
    assert.equal(result.totalSets, 8)
    assert.deepEqual(result.exercises[1].sets, [
        "12 × 26 kg",
        "12 × 26 kg",
        "8 × 26 kg (falha)",
    ])
    assert.deepEqual(result.exercises[2].sets, ["1 min", "1 min"])
    assert.equal(saved.length, 1)
})

test("devolve as linhas não entendidas e não grava nada", () => {
    const { saved, addWorkout } = fakeStore()
    const result = call(addWorkout, "log_workout_from_text", {
        text: "Supino: 3 séries de 10 x 60kg\nfoi um bom treino",
    })

    assert.equal(result.ok, false)
    assert.match(result.error, /Nada foi gravado.*linha 2/)
    assert.equal(saved.length, 0)
})

test("registra um treino estruturado, com a data de hoje por padrão", () => {
    const { saved, addWorkout } = fakeStore()
    const result = call(addWorkout, "log_workout", {
        name: "Costas",
        exercises: [
            { name: "Barra fixa", sets: [{ reps: 8, weightKg: 0 }] },
            {
                name: "Prancha",
                sets: [{ durationSeconds: 60, weightKg: 0, unilateral: false }],
            },
        ],
    })

    assert.equal(result.ok, true)
    assert.match(saved[0].performedAt, /^\d{4}-\d{2}-\d{2}$/)

    const invalid = call(addWorkout, "log_workout", {
        name: "Costas",
        exercises: [{ name: "Barra fixa", sets: [{ weightKg: 0 }] }],
    })
    assert.equal(invalid.ok, false)
    assert.match(invalid.error, /repetições ou a duração/)
    assert.equal(saved.length, 1)
})

test("falha de forma legível com argumentos ruins", () => {
    const { saved, addWorkout } = fakeStore()
    const broken = JSON.parse(
        prepareWorkoutTool(addWorkout, "log_workout", "{nao e json").run(),
    )
    assert.equal(broken.ok, false)
    assert.equal(call(addWorkout, "log_workout_from_text", {}).ok, false)
    assert.match(call(addWorkout, "outra", {}).error, /desconhecida/)
    assert.equal(saved.length, 0)
})
