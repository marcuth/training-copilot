import { z } from "zod"

export const bodyWeightInputSchema = z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data válida."),
    weightKg: z
        .number()
        .positive("O peso precisa ser maior que zero.")
        .max(999),
})

export const foodEntryInputSchema = z.object({
    description: z.string().trim().min(1, "Descreva o que comeu.").max(2000),
    recordedAt: z.string().min(16).max(40),
})

export function localDateTime(value = new Date()): string {
    const pad = (number: number): string => String(number).padStart(2, "0")
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}T${pad(value.getHours())}:${pad(value.getMinutes())}`
}

/** Aceita também ISO com fuso e converte para a hora local usada pelo formulário. */
export function normalizeLocalDateTime(value: string): string {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return value
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) throw new Error("Data e hora inválidas.")
    return localDateTime(date)
}
