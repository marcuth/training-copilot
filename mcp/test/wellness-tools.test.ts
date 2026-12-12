import assert from "node:assert/strict"
import { test } from "node:test"

import {
    WELLNESS_TOOLS,
    prepareWellnessTool,
} from "../../src/lib/ai/wellness-tools"
import type { BodyWeightEntry, FoodEntry } from "../../src/types"

function makeWriters() {
    const weights: BodyWeightEntry[] = []
    const foods: FoodEntry[] = []
    const writers = {
        saveWeight(date: string, weightKg: number): BodyWeightEntry {
            const entry = {
                id: "weight-1",
                date,
                weightKg,
                createdAt: "2026-01-01T00:00:00.000Z",
                updatedAt: "2026-01-01T00:00:00.000Z",
            }
            weights.push(entry)
            return entry
        },
        logFood(description: string, recordedAt: string): FoodEntry {
            const entry = {
                id: "food-1",
                description,
                recordedAt,
                createdAt: "2026-01-01T00:00:00.000Z",
                updatedAt: "2026-01-01T00:00:00.000Z",
            }
            foods.push(entry)
            return entry
        },
    }
    return { writers, weights, foods }
}

test("expõe ferramentas do Copilot para peso e alimentação", () => {
    assert.deepEqual(
        WELLNESS_TOOLS.map(
            (tool) => tool.type === "function" && tool.function.name,
        ),
        ["log_body_weight", "log_food_entry"],
    )
})

test("registra peso com a data fornecida e rejeita peso inválido", () => {
    const { writers, weights } = makeWriters()
    const result = JSON.parse(
        prepareWellnessTool(
            writers,
            "log_body_weight",
            JSON.stringify({ date: "2026-12-12", weightKg: 72.4 }),
        ).run(),
    )
    assert.equal(result.ok, true)
    assert.equal(weights[0].date, "2026-12-12")
    assert.equal(weights[0].weightKg, 72.4)
    const invalid = JSON.parse(
        prepareWellnessTool(
            writers,
            "log_body_weight",
            JSON.stringify({ weightKg: -2 }),
        ).run(),
    )
    assert.equal(invalid.ok, false)
    assert.equal(weights.length, 1)
})

test("registra a descrição alimentar e normaliza o horário para hora local", () => {
    const { writers, foods } = makeWriters()
    const result = JSON.parse(
        prepareWellnessTool(
            writers,
            "log_food_entry",
            JSON.stringify({
                description: "  Arroz e feijão  ",
                recordedAt: "2026-12-12T12:30:00-03:00",
            }),
        ).run(),
    )
    assert.equal(result.ok, true)
    assert.equal(foods[0].description, "Arroz e feijão")
    assert.match(foods[0].recordedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
})
