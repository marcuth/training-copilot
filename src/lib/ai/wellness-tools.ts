import type { ChatCompletionTool } from "openai/resources/chat/completions"
import { z } from "zod"

import {
    bodyWeightInputSchema,
    foodEntryInputSchema,
    localDateTime,
    normalizeLocalDateTime,
} from "../../schemas/wellness"
import type { BodyWeightEntry, FoodEntry } from "../../types"
import { todayDate } from "../workouts"

const weightSchema = bodyWeightInputSchema.extend({
    date: bodyWeightInputSchema.shape.date.optional(),
})

const foodSchema = foodEntryInputSchema.extend({
    recordedAt: foodEntryInputSchema.shape.recordedAt.optional(),
})

function parametersOf(schema: z.ZodType): Record<string, unknown> {
    const { $schema, ...parameters } = z.toJSONSchema(schema, {
        io: "input",
    }) as Record<string, unknown>
    void $schema
    return parameters
}

export const WELLNESS_TOOLS: ChatCompletionTool[] = [
    {
        type: "function",
        function: {
            name: "log_body_weight",
            description:
                "Registra ou corrige o peso em jejum de um dia. Só use quando o usuário pedir para guardar o peso. Um registro por dia; se houver outro, ele será corrigido.",
            parameters: parametersOf(weightSchema),
        },
    },
    {
        type: "function",
        function: {
            name: "log_food_entry",
            description:
                "Anota em texto livre o que o usuário comeu, sem calcular calorias ou macros. Só use quando ele pedir para guardar uma refeição. Data e hora opcionais; padrão agora.",
            parameters: parametersOf(foodSchema),
        },
    },
]

export interface WellnessToolWriters {
    saveWeight: (date: string, weightKg: number) => BodyWeightEntry
    logFood: (description: string, recordedAt: string) => FoodEntry
}

function failure(error: string): string {
    return JSON.stringify({ ok: false, error })
}

export function prepareWellnessTool(
    writers: WellnessToolWriters,
    name: string,
    rawArguments: string,
): { activity: string; run: () => string } {
    let args: unknown
    try {
        args = rawArguments.trim() ? JSON.parse(rawArguments) : {}
    } catch {
        return {
            activity: "Salvando no diário",
            run: () => failure("Argumentos inválidos."),
        }
    }

    if (name === "log_body_weight") {
        return {
            activity: "Registrando o peso",
            run: () => {
                const parsed = weightSchema.safeParse(args)
                if (!parsed.success)
                    return failure(z.prettifyError(parsed.error))
                const entry = writers.saveWeight(
                    parsed.data.date ?? todayDate(),
                    parsed.data.weightKg,
                )
                return JSON.stringify({
                    ok: true,
                    date: entry.date,
                    weightKg: entry.weightKg,
                })
            },
        }
    }

    if (name === "log_food_entry") {
        return {
            activity: "Anotando a alimentação",
            run: () => {
                const parsed = foodSchema.safeParse(args)
                if (!parsed.success)
                    return failure(z.prettifyError(parsed.error))
                try {
                    const entry = writers.logFood(
                        parsed.data.description,
                        normalizeLocalDateTime(
                            parsed.data.recordedAt ?? localDateTime(),
                        ),
                    )
                    return JSON.stringify({
                        ok: true,
                        description: entry.description,
                        recordedAt: entry.recordedAt,
                    })
                } catch (error) {
                    return failure(
                        error instanceof Error
                            ? error.message
                            : "Não foi possível anotar a alimentação.",
                    )
                }
            },
        }
    }

    return {
        activity: "Salvando no diário",
        run: () => failure(`Ferramenta desconhecida: ${name}`),
    }
}
