import { z } from "zod"

/** Formato compartilhado entre o formulário do app e as ferramentas do MCP. */

export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export const setSchema = z
    .object({
        reps: z
            .number("Use um número")
            .int("Use um número inteiro")
            .min(1, "Mínimo de 1 repetição")
            .max(1000, "Valor alto demais")
            .optional(),
        weightKg: z
            .number("Informe a carga (0 para peso do corpo)")
            .min(0, "A carga não pode ser negativa")
            .max(2000, "Valor alto demais"),
        durationSeconds: z
            .number("Use um número")
            .int("Use um número inteiro")
            .min(1, "Mínimo de 1 segundo")
            .max(86400, "Valor alto demais")
            .optional(),
        toFailure: z.boolean().optional(),
        unilateral: z.boolean().optional(),
    })
    .refine(
        (set) => set.reps !== undefined || set.durationSeconds !== undefined,
        { message: "Informe as repetições ou a duração", path: ["reps"] },
    )

export const exerciseSchema = z.object({
    name: z.string().trim().min(1, "Dê um nome ao exercício"),
    notes: z.string().trim().optional(),
    sets: z.array(setSchema).min(1, "Adicione ao menos uma série"),
})

export const workoutSchema = z.object({
    name: z.string().trim().min(1, "Dê um nome ao treino"),
    performedAt: z
        .string()
        .regex(DATE_PATTERN, "Use o formato AAAA-MM-DD")
        .refine((value) => !Number.isNaN(Date.parse(value)), "Data inválida"),
    durationMinutes: z
        .number("Use um número")
        .int("Use um número inteiro")
        .min(1, "Mínimo de 1 minuto")
        .max(1440, "Valor alto demais")
        .optional(),
    notes: z.string().trim().optional(),
    exercises: z.array(exerciseSchema).min(1, "Adicione ao menos um exercício"),
})

export type WorkoutInput = z.infer<typeof workoutSchema>
