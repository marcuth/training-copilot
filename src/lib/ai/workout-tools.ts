import type { ChatCompletionTool } from "openai/resources/chat/completions"
import { z } from "zod"

import {
    describeSet,
    formatDate,
    todayDate,
    workoutSetCount,
} from "../workouts"
import { workoutSchema, type WorkoutInput } from "../../schemas/workout"
import { workoutInputFromText } from "../workout-text"
import type { Workout } from "../../types"

/** Ferramentas (function calling) com que o Copilot registra treinos a partir da conversa. */

const structuredSchema = workoutSchema.extend({
    performedAt: workoutSchema.shape.performedAt.optional(),
})

function parametersOf(schema: z.ZodType): Record<string, unknown> {
    const { $schema, ...parameters } = z.toJSONSchema(schema, {
        io: "input",
    }) as Record<string, unknown>
    void $schema
    return parameters
}

const fromTextSchema = z.object({
    text: z
        .string()
        .describe(
            'O treino exatamente como o usuário escreveu, uma linha por exercício, ex.: "Supino: 3 séries de 12 x 40kg".',
        ),
    name: z.string().optional().describe("Nome do treino, se o usuário deu um"),
    performedAt: z
        .string()
        .optional()
        .describe("Data AAAA-MM-DD, só se o usuário informou; padrão: hoje"),
})

export const WORKOUT_TOOLS: ChatCompletionTool[] = [
    {
        type: "function",
        function: {
            name: "log_workout_from_text",
            description:
                'Registra um treino a partir de texto livre, uma linha por exercício. Entende séries, repetições, carga em kg, duração (1m, 45s) e as marcas (falha) e (unilateral). Exemplos: "Mesa flexora: 2 séries de 12 x 26kg, 1 série de 8 x 26kg (falha)", "Desenvolvimento: 2 séries 40kg x 12", "Prancha: 2 séries de 1m". Linhas opcionais: "Treino: nome", "Data: DD/MM/AAAA", "Duração: 60 min", "Obs: texto". Se alguma linha não for entendida, nada é gravado e ela é devolvida.',
            parameters: parametersOf(fromTextSchema),
        },
    },
    {
        type: "function",
        function: {
            name: "log_workout",
            description:
                "Registra um treino com dados já estruturados. Use só quando o usuário descreveu o treino de um jeito que não cabe em uma lista de linhas (frase corrida, por exemplo).",
            parameters: parametersOf(structuredSchema),
        },
    },
]

export interface PreparedTool {
    /** Texto curto para mostrar enquanto a ferramenta roda */
    activity: string
    /** Devolve o resultado como texto, para o modelo */
    run: () => string
}

export interface AsyncPreparedTool extends Omit<PreparedTool, "run"> {
    run: () => Promise<string>
}

function summaryOf(workout: Workout): Record<string, unknown> {
    return {
        ok: true,
        workoutId: workout.id,
        name: workout.name,
        performedAt: workout.performedAt,
        date: formatDate(workout.performedAt),
        totalSets: workoutSetCount(workout),
        exercises: workout.exercises.map((exercise) => ({
            name: exercise.name,
            sets: exercise.sets.map(describeSet),
        })),
    }
}

function failure(error: string): string {
    return JSON.stringify({ ok: false, error })
}

function parseArguments(raw: string): unknown {
    try {
        return raw.trim() ? JSON.parse(raw) : {}
    } catch {
        return undefined
    }
}

export function prepareWorkoutTool(
    addWorkout: (input: WorkoutInput) => Workout,
    name: string,
    rawArguments: string,
): PreparedTool {
    const activity = "Registrando o treino"
    const args = parseArguments(rawArguments)

    if (args === undefined) {
        return {
            activity,
            run: () => failure("Argumentos não são um JSON válido."),
        }
    }

    if (name === "log_workout_from_text") {
        return {
            activity,
            run: () => {
                const parsed = fromTextSchema.safeParse(args)
                if (!parsed.success) {
                    return failure(
                        `Argumentos inválidos: ${z.prettifyError(parsed.error)}`,
                    )
                }
                const { input, unparsed } = workoutInputFromText(
                    parsed.data.text,
                    {
                        name: parsed.data.name,
                        performedAt: parsed.data.performedAt,
                    },
                )
                if (unparsed.length > 0) {
                    return failure(
                        `Nada foi gravado. Linhas não entendidas: ${unparsed
                            .map(
                                (item) =>
                                    `linha ${item.line} "${item.text}" (${item.reason})`,
                            )
                            .join(
                                "; ",
                            )}. Reescreva essas linhas no formato "Nome: N séries de R x Ckg" sem inventar dados e chame de novo, ou pergunte ao usuário.`,
                    )
                }
                const valid = workoutSchema.safeParse(input)
                if (!valid.success) {
                    return failure(
                        `Treino inválido: ${z.prettifyError(valid.error)}`,
                    )
                }
                return JSON.stringify(summaryOf(addWorkout(valid.data)))
            },
        }
    }

    if (name === "log_workout") {
        return {
            activity,
            run: () => {
                const parsed = structuredSchema.safeParse(args)
                if (!parsed.success) {
                    return failure(
                        `Treino inválido: ${z.prettifyError(parsed.error)}`,
                    )
                }
                return JSON.stringify(
                    summaryOf(
                        addWorkout({
                            ...parsed.data,
                            performedAt: parsed.data.performedAt ?? todayDate(),
                        }),
                    ),
                )
            },
        }
    }

    return { activity, run: () => failure(`Ferramenta desconhecida: ${name}`) }
}
