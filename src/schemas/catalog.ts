import { z } from "zod"

export const MUSCLE_GROUPS = [
    "Peito",
    "Costas",
    "Ombros",
    "Bíceps",
    "Tríceps",
    "Antebraço",
    "Pernas",
    "Glúteos",
    "Panturrilha",
    "Abdômen",
    "Corpo todo",
    "Cardio",
] as const

export type MuscleGroup = (typeof MUSCLE_GROUPS)[number]

export const catalogExerciseSchema = z.object({
    name: z.string().trim().min(1, "Dê um nome ao exercício"),
    muscleGroup: z.enum(MUSCLE_GROUPS, "Escolha o grupo muscular"),
    equipment: z.string().trim().optional(),
    notes: z.string().trim().optional(),
})

export type CatalogExerciseInput = z.infer<typeof catalogExerciseSchema>
