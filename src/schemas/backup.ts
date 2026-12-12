import { z } from "zod"

import type {
    AiProvider,
    AppSettings,
    BodyWeightEntry,
    CatalogExercise,
    ChatMessage,
    ChatSession,
    FoodEntry,
    Workout,
} from "../types"

export const BACKUP_FORMAT = "training-copilot-backup"
export const BACKUP_VERSION = 1

export class BackupError extends Error {
    constructor(message: string) {
        super(message)
        this.name = "BackupError"
    }
}

export interface BackupData {
    settings: AppSettings | null
    providers: AiProvider[]
    catalog: CatalogExercise[]
    workouts: Workout[]
    sessions: ChatSession[]
    messages: ChatMessage[]
    bodyWeights: BodyWeightEntry[]
    foodEntries: FoodEntry[]
}

export interface BackupFile {
    format: typeof BACKUP_FORMAT
    version: number
    exportedAt: string
    data: BackupData
}

export interface BackupCounts {
    workouts: number
    providers: number
    exercises: number
    sets: number
    catalog: number
    sessions: number
    messages: number
    bodyWeights: number
    foodEntries: number
}

export interface ParsedBackup {
    data: BackupData
    counts: BackupCounts
    exportedAt: string
}

const timestamp = z.string().min(1)
const settingsSchema = z.object({
    id: z.string(),
    theme: z.enum(["dark", "light", "system"]),
    activeModelId: z.string().optional(),
    activeProviderId: z.string().optional(),
    language: z.string(),
    catalogSeeded: z.boolean().optional(),
    trainingPlan: z
        .array(
            z.object({
                id: z.string(),
                name: z.string(),
                plannedAt: z.string(),
                actualDate: z.string().optional(),
                completedAt: z.string().optional(),
            }),
        )
        .optional(),
    nutritionPlan: z
        .object({
            waterGoalMl: z.number().optional(),
            items: z.array(
                z.object({
                    id: z.string(),
                    name: z.string(),
                    amount: z.string(),
                    time: z.string(),
                    completedDates: z.array(z.string()).optional(),
                }),
            ),
            waterEntries: z.array(
                z.object({
                    id: z.string(),
                    date: z.string(),
                    amountMl: z.number(),
                }),
            ),
        })
        .optional(),
    firecrawlApiKey: z.string().optional(),
    firecrawlBaseUrl: z.string().optional(),
    webSearchEnabled: z.boolean().optional(),
    createdAt: timestamp,
    updatedAt: timestamp,
})

const providerSchema = z.object({
    id: z.string().min(1),
    name: z.string(),
    baseUrl: z.string(),
    apiKey: z.string().optional(),
    defaultModel: z.string(),
    isDefault: z.boolean(),
    createdAt: timestamp,
    updatedAt: timestamp,
})

const catalogSchema = z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    muscleGroup: z.string(),
    equipment: z.string().optional(),
    notes: z.string().optional(),
    createdAt: timestamp,
    updatedAt: timestamp,
})

const workoutSchema = z.object({
    id: z.string().min(1),
    name: z.string(),
    performedAt: z.string(),
    durationMinutes: z.number().optional(),
    notes: z.string().optional(),
    createdAt: timestamp,
    updatedAt: timestamp,
    exercises: z.array(
        z.object({
            id: z.string().min(1),
            name: z.string(),
            catalogId: z.string().optional(),
            notes: z.string().optional(),
            sets: z.array(
                z.object({
                    id: z.string().min(1),
                    reps: z.number().optional(),
                    weightKg: z.number(),
                    durationSeconds: z.number().optional(),
                    toFailure: z.boolean().optional(),
                    unilateral: z.boolean().optional(),
                }),
            ),
        }),
    ),
})

const messageSchema = z.object({
    id: z.string().min(1),
    sessionId: z.string().min(1),
    role: z.enum(["user", "assistant", "system"]),
    content: z.string(),
    contextUsed: z.string().optional(),
    modelUsed: z.string().optional(),
    createdAt: timestamp,
})

const bodyWeightSchema = z.object({
    id: z.string().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    weightKg: z.number().positive(),
    createdAt: timestamp,
    updatedAt: timestamp,
})

const foodEntrySchema = z.object({
    id: z.string().min(1),
    description: z.string().trim().min(1),
    recordedAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
})

const sessionSchema = z.object({
    id: z.string().min(1),
    createdAt: timestamp,
    updatedAt: timestamp,
    title: z.string(),
    messages: z.array(messageSchema).optional(),
})

const backupSchema = z.object({
    format: z.literal(BACKUP_FORMAT),
    version: z.number().int().positive(),
    exportedAt: timestamp,
    data: z.object({
        settings: settingsSchema.nullable(),
        providers: z.array(providerSchema),
        catalog: z.array(catalogSchema),
        workouts: z.array(workoutSchema),
        sessions: z.array(sessionSchema),
        messages: z.array(messageSchema),
        bodyWeights: z.array(bodyWeightSchema).default([]),
        foodEntries: z.array(foodEntrySchema).default([]),
    }),
})

export function parseBackup(text: string): ParsedBackup {
    let json: unknown
    try {
        json = JSON.parse(text)
    } catch {
        throw new BackupError("O arquivo não contém um JSON válido.")
    }

    const parsed = backupSchema.safeParse(json)
    if (!parsed.success) {
        throw new BackupError(
            "O arquivo não é um backup válido do Training Copilot.",
        )
    }
    if (parsed.data.version > BACKUP_VERSION) {
        throw new BackupError(
            "Este backup foi criado por uma versão mais nova do Training Copilot.",
        )
    }
    if (parsed.data.version > BACKUP_VERSION) {
        throw new BackupError(
            "Este backup foi criado por uma versão mais nova do app.",
        )
    }

    const data = parsed.data.data as BackupData
    return {
        data,
        exportedAt: parsed.data.exportedAt,
        counts: {
            workouts: data.workouts.length,
            providers: data.providers.length,
            exercises: data.workouts.reduce(
                (total, workout) => total + workout.exercises.length,
                0,
            ),
            sets: data.workouts.reduce(
                (total, workout) =>
                    total +
                    workout.exercises.reduce(
                        (count, exercise) => count + exercise.sets.length,
                        0,
                    ),
                0,
            ),
            catalog: data.catalog.length,
            sessions: data.sessions.length,
            messages: data.messages.length,
            bodyWeights: data.bodyWeights.length,
            foodEntries: data.foodEntries.length,
        },
    }
}
