import {
    assembleWorkouts,
    bodyWeightToRow,
    catalogToRow,
    foodEntryToRow,
    messageToRow,
    providerToRow,
    requiredText,
    rowToCatalog,
    rowToBodyWeight,
    rowToFoodEntry,
    rowToMessage,
    rowToProvider,
    rowToSession,
    sessionToRow,
    workoutToRows,
} from "./rows"
import type {
    AiProvider,
    AppSettings,
    BodyWeightEntry,
    CatalogExercise,
    ChatMessage,
    ChatSession,
    FoodEntry,
    NutritionPlan,
    TrainingPlanItem,
    Workout,
} from "../../types"
import {
    dbBatch,
    dbSelect,
    insertIgnoreStatement,
    upsertStatement,
    type SqlStatement,
} from "./sqlite"
import {
    DEFAULT_CATALOG,
    catalogKey,
    defaultCatalogId,
    relinkChanges,
} from "../catalog"
import { relinkStatements, saveWorkoutStatements } from "./workout-statements"
import type { BackupData, BackupFile } from "../../schemas/backup"
import type { CatalogExerciseInput } from "../../schemas/catalog"
import type { WorkoutInput } from "../../schemas/workout"
import { workoutFromInput } from "../workouts"

// ─── Helpers ─────────────────────────────────────────────────────────────────

function now(): string {
    return new Date().toISOString()
}

function generateId(): string {
    return crypto.randomUUID()
}

function clone<T>(value: T): T {
    return structuredClone(value)
}

// ─── Cache em memória ─────────────────────────────────────────────────────────
//
// O SQLite é a fonte de verdade. Na inicialização (initDatabase) tudo é lido
// para a memória, o que mantém a API abaixo síncrona. Cada escrita atualiza o
// cache e grava no banco imediatamente, em ordem, através de uma fila.

interface Cache {
    settings: AppSettings | null
    providers: AiProvider[]
    workouts: Workout[]
    catalog: CatalogExercise[]
    sessions: ChatSession[]
    messages: ChatMessage[]
    bodyWeights: BodyWeightEntry[]
    foodEntries: FoodEntry[]
}

const cache: Cache = {
    settings: null,
    providers: [],
    workouts: [],
    catalog: [],
    sessions: [],
    messages: [],
    bodyWeights: [],
    foodEntries: [],
}

const SETTINGS_KEY = "app"

let writeQueue: Promise<void> = Promise.resolve()

function persist(statements: SqlStatement[]): void {
    if (statements.length === 0) return

    writeQueue = writeQueue
        .then(() => dbBatch(statements))
        .catch((error: unknown) => {
            console.error("Falha ao gravar no banco de dados", error)
        })
}

/** Aguarda todas as gravações pendentes terminarem. */
export function flushDatabase(): Promise<void> {
    return writeQueue
}

/** Produz um backup completo do conteúdo atualmente carregado do SQLite. */
export function exportBackup(): BackupFile {
    return {
        format: "training-copilot-backup",
        version: 1,
        exportedAt: now(),
        data: {
            settings: clone(cache.settings),
            providers: clone(cache.providers),
            catalog: clone(cache.catalog),
            workouts: clone(cache.workouts),
            sessions: clone(cache.sessions),
            messages: clone(cache.messages),
            bodyWeights: clone(cache.bodyWeights),
            foodEntries: clone(cache.foodEntries),
        },
    }
}

/** Substitui todos os dados do banco numa única transação. */
export async function restoreBackup(data: BackupData): Promise<void> {
    await flushDatabase()

    const statements: SqlStatement[] = [
        { sql: "DELETE FROM chat_messages" },
        { sql: "DELETE FROM chat_sessions" },
        { sql: "DELETE FROM food_entries" },
        { sql: "DELETE FROM body_weight_entries" },
        { sql: "DELETE FROM workout_sets" },
        { sql: "DELETE FROM workout_exercises" },
        { sql: "DELETE FROM workouts" },
        { sql: "DELETE FROM exercise_catalog" },
        { sql: "DELETE FROM ai_providers" },
        { sql: "DELETE FROM settings" },
    ]

    if (data.settings) {
        statements.push(
            upsertStatement(
                "settings",
                { key: SETTINGS_KEY, value: JSON.stringify(data.settings) },
                "key",
            ),
        )
    }
    statements.push(
        ...data.providers.map((provider) =>
            upsertStatement("ai_providers", providerToRow(provider)),
        ),
        ...data.catalog.map((exercise) =>
            upsertStatement(
                "exercise_catalog",
                catalogToRow(exercise, catalogKey(exercise.name)),
            ),
        ),
    )
    statements.push(
        ...(data.bodyWeights ?? []).map((entry) =>
            upsertStatement("body_weight_entries", bodyWeightToRow(entry)),
        ),
        ...(data.foodEntries ?? []).map((entry) =>
            upsertStatement("food_entries", foodEntryToRow(entry)),
        ),
    )

    for (const workout of data.workouts) {
        const rows = workoutToRows(workout)
        statements.push(upsertStatement("workouts", rows.workout))
        statements.push(
            ...rows.exercises.map((row) =>
                upsertStatement("workout_exercises", row),
            ),
            ...rows.sets.map((row) => upsertStatement("workout_sets", row)),
        )
    }
    statements.push(
        ...data.sessions.map((session) =>
            upsertStatement("chat_sessions", sessionToRow(session)),
        ),
        ...data.messages.map((message) =>
            upsertStatement("chat_messages", messageToRow(message)),
        ),
    )

    await dbBatch(statements)
    await loadCache()
}

// ─── Inicialização ───────────────────────────────────────────────────────────

async function readDatabase(): Promise<Cache> {
    const [
        settings,
        providers,
        workouts,
        exercises,
        sets,
        catalog,
        sessions,
        messages,
        bodyWeights,
        foodEntries,
    ] = await Promise.all([
        dbSelect("SELECT value FROM settings WHERE key = ?1", [SETTINGS_KEY]),
        dbSelect("SELECT * FROM ai_providers ORDER BY created_at"),
        dbSelect("SELECT * FROM workouts ORDER BY created_at"),
        dbSelect("SELECT * FROM workout_exercises ORDER BY rowid"),
        dbSelect("SELECT * FROM workout_sets ORDER BY rowid"),
        dbSelect("SELECT * FROM exercise_catalog ORDER BY name_key"),
        dbSelect("SELECT * FROM chat_sessions ORDER BY created_at"),
        dbSelect("SELECT * FROM chat_messages ORDER BY created_at, rowid"),
        dbSelect("SELECT * FROM body_weight_entries ORDER BY date DESC"),
        dbSelect("SELECT * FROM food_entries ORDER BY recorded_at DESC"),
    ])

    return {
        settings: settings[0]
            ? (JSON.parse(requiredText(settings[0].value)) as AppSettings)
            : null,
        providers: providers.map(rowToProvider),
        workouts: assembleWorkouts(workouts, exercises, sets),
        catalog: catalog.map(rowToCatalog),
        sessions: sessions.map(rowToSession),
        messages: messages.map(rowToMessage),
        bodyWeights: bodyWeights.map(rowToBodyWeight),
        foodEntries: foodEntries.map(rowToFoodEntry),
    }
}

async function loadCache(): Promise<void> {
    Object.assign(cache, await readDatabase())
}

/**
 * Recarrega o cache depois que outro processo (o servidor MCP) gravou no banco.
 * Se o app gravar durante a leitura, o resultado já nasce velho e é relido.
 */
export async function reloadDatabase(): Promise<void> {
    let queue: Promise<void>
    let snapshot: Cache
    do {
        queue = writeQueue
        await queue
        snapshot = await readDatabase()
    } while (queue !== writeQueue)
    Object.assign(cache, snapshot)
}

let initialization: Promise<void> | null = null

/** Cria o catálogo inicial uma única vez; o que o usuário apagar depois não volta. */
async function seedCatalog(): Promise<void> {
    if (cache.settings?.catalogSeeded) return

    const timestamp = now()
    await dbBatch(
        DEFAULT_CATALOG.map((item) =>
            insertIgnoreStatement(
                "exercise_catalog",
                catalogToRow(
                    {
                        id: defaultCatalogId(item.name),
                        name: item.name,
                        muscleGroup: item.muscleGroup,
                        createdAt: timestamp,
                        updatedAt: timestamp,
                    },
                    catalogKey(item.name),
                ),
            ),
        ),
    )
    await loadCache()

    // treinos que já existiam passam a apontar para o catálogo
    persist(relinkStatements(relinkChanges(cache.workouts, cache.catalog)))
    saveSettings({ catalogSeeded: true })
    await flushDatabase()
    await loadCache()
}

/** Abre o banco e carrega tudo para a memória. Deve ser aguardada antes de renderizar. */
export function initDatabase(): Promise<void> {
    initialization ??= (async () => {
        await loadCache()
        await seedCatalog()
    })()
    return initialization
}

// ─── AppSettings ──────────────────────────────────────────────────────────────

export function getSettings(): AppSettings {
    if (cache.settings) return clone(cache.settings)

    return {
        id: "default",
        theme: "system",
        language: "pt-BR",
        createdAt: now(),
        updatedAt: now(),
    }
}

export function saveSettings(
    data: Partial<Omit<AppSettings, "id" | "createdAt">>,
): AppSettings {
    const current = getSettings()
    const updated: AppSettings = { ...current, ...data, updatedAt: now() }
    cache.settings = updated
    persist([
        upsertStatement(
            "settings",
            { key: SETTINGS_KEY, value: JSON.stringify(updated) },
            "key",
        ),
    ])
    return clone(updated)
}

export function getTrainingPlan(): TrainingPlanItem[] {
    return clone(cache.settings?.trainingPlan ?? [])
}

export function saveTrainingPlan(items: TrainingPlanItem[]): void {
    saveSettings({ trainingPlan: clone(items) })
}

export function getNutritionPlan(): NutritionPlan {
    return clone(
        cache.settings?.nutritionPlan ?? { items: [], waterEntries: [] },
    )
}

export function saveNutritionPlan(plan: NutritionPlan): void {
    saveSettings({ nutritionPlan: clone(plan) })
}

// ─── Peso e alimentação ──────────────────────────────────────────────────────

export function getBodyWeightEntries(): BodyWeightEntry[] {
    return clone(
        [...cache.bodyWeights].sort((a, b) => b.date.localeCompare(a.date)),
    )
}

export function getBodyWeightForDate(
    date: string,
): BodyWeightEntry | undefined {
    const entry = cache.bodyWeights.find((item) => item.date === date)
    return entry ? clone(entry) : undefined
}

/** Salva ou corrige o peso do dia; a restrição UNIQUE(date) protege no SQLite. */
export function saveBodyWeightEntry(
    date: string,
    weightKg: number,
): BodyWeightEntry {
    const existing = cache.bodyWeights.find((item) => item.date === date)
    const timestamp = now()
    const entry: BodyWeightEntry = {
        id: existing?.id ?? generateId(),
        date,
        weightKg,
        createdAt: existing?.createdAt ?? timestamp,
        updatedAt: timestamp,
    }
    cache.bodyWeights = [
        ...cache.bodyWeights.filter((item) => item.date !== date),
        entry,
    ]
    persist([
        {
            sql: "INSERT INTO body_weight_entries (id, date, weight_kg, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(date) DO UPDATE SET id = excluded.id, weight_kg = excluded.weight_kg, updated_at = excluded.updated_at",
            params: [
                entry.id,
                entry.date,
                entry.weightKg,
                entry.createdAt,
                entry.updatedAt,
            ],
        },
    ])
    return clone(entry)
}

export function deleteBodyWeightEntry(id: string): void {
    cache.bodyWeights = cache.bodyWeights.filter((item) => item.id !== id)
    persist([
        { sql: "DELETE FROM body_weight_entries WHERE id = ?1", params: [id] },
    ])
}

export function getFoodEntries(): FoodEntry[] {
    return clone(
        [...cache.foodEntries].sort((a, b) =>
            b.recordedAt.localeCompare(a.recordedAt),
        ),
    )
}

export function createFoodEntry(
    description: string,
    recordedAt: string,
): FoodEntry {
    const timestamp = now()
    const entry: FoodEntry = {
        id: generateId(),
        description: description.trim(),
        recordedAt,
        createdAt: timestamp,
        updatedAt: timestamp,
    }
    cache.foodEntries.push(entry)
    persist([upsertStatement("food_entries", foodEntryToRow(entry))])
    return clone(entry)
}

export function updateFoodEntry(
    id: string,
    description: string,
    recordedAt: string,
): FoodEntry | null {
    const index = cache.foodEntries.findIndex((item) => item.id === id)
    if (index < 0) return null
    cache.foodEntries[index] = {
        ...cache.foodEntries[index],
        description: description.trim(),
        recordedAt,
        updatedAt: now(),
    }
    persist([
        upsertStatement(
            "food_entries",
            foodEntryToRow(cache.foodEntries[index]),
        ),
    ])
    return clone(cache.foodEntries[index])
}

export function deleteFoodEntry(id: string): void {
    cache.foodEntries = cache.foodEntries.filter((item) => item.id !== id)
    persist([{ sql: "DELETE FROM food_entries WHERE id = ?1", params: [id] }])
}

// ─── AiProvider ───────────────────────────────────────────────────────────────

export function getProviders(): AiProvider[] {
    return clone(cache.providers)
}

function persistProviders(): void {
    persist(
        cache.providers.map((provider) =>
            upsertStatement("ai_providers", providerToRow(provider)),
        ),
    )
}

export function createProvider(
    data: Omit<AiProvider, "id" | "createdAt" | "updatedAt">,
): AiProvider {
    const provider: AiProvider = {
        ...data,
        id: generateId(),
        createdAt: now(),
        updatedAt: now(),
    }
    if (data.isDefault) {
        cache.providers.forEach((p) => (p.isDefault = false))
    }
    cache.providers.push(provider)
    persistProviders()
    return clone(provider)
}

export function updateProvider(
    id: string,
    data: Partial<Omit<AiProvider, "id" | "createdAt">>,
): AiProvider | null {
    const idx = cache.providers.findIndex((p) => p.id === id)
    if (idx === -1) return null
    if (data.isDefault) {
        cache.providers.forEach((p) => (p.isDefault = false))
    }
    cache.providers[idx] = {
        ...cache.providers[idx],
        ...data,
        updatedAt: now(),
    }
    persistProviders()
    return clone(cache.providers[idx])
}

export function deleteProvider(id: string): void {
    cache.providers = cache.providers.filter((p) => p.id !== id)
    persist([{ sql: "DELETE FROM ai_providers WHERE id = ?1", params: [id] }])
}

export function getDefaultProvider(): AiProvider | undefined {
    return getProviders().find((p) => p.isDefault)
}

// ─── Workout ──────────────────────────────────────────────────────────────────

export function getWorkouts(): Workout[] {
    return clone(cache.workouts)
}

export function getWorkoutById(id: string): Workout | undefined {
    return getWorkouts().find((w) => w.id === id)
}

export function createWorkout(input: WorkoutInput): Workout {
    const workout = workoutFromInput(input, undefined, cache.catalog)
    cache.workouts.push(workout)
    persist(saveWorkoutStatements(workout))
    return clone(workout)
}

export function updateWorkout(id: string, input: WorkoutInput): Workout | null {
    const idx = cache.workouts.findIndex((w) => w.id === id)
    if (idx === -1) return null
    cache.workouts[idx] = workoutFromInput(
        input,
        cache.workouts[idx],
        cache.catalog,
    )
    persist(saveWorkoutStatements(cache.workouts[idx]))
    return clone(cache.workouts[idx])
}

export function deleteWorkout(id: string): void {
    cache.workouts = cache.workouts.filter((w) => w.id !== id)
    // exercícios e séries saem em cascata (ON DELETE CASCADE)
    persist([{ sql: "DELETE FROM workouts WHERE id = ?1", params: [id] }])
}

// ─── Catálogo de exercícios ──────────────────────────────────────────────────

export function getCatalog(): CatalogExercise[] {
    return clone(cache.catalog)
}

function cleanText(value: string | undefined): string | undefined {
    return value?.trim() || undefined
}

/** Reaplica o vínculo por nome em todos os treinos depois de mudar o catálogo. */
function relinkWorkouts(): SqlStatement[] {
    const changes = relinkChanges(cache.workouts, cache.catalog)
    const byId = new Map(changes.map((change) => [change.exerciseId, change]))
    for (const workout of cache.workouts) {
        for (const exercise of workout.exercises) {
            const change = byId.get(exercise.id)
            if (change) exercise.catalogId = change.catalogId ?? undefined
        }
    }
    return relinkStatements(changes)
}

function assertUniqueName(name: string, exceptId?: string): void {
    const key = catalogKey(name)
    const clash = cache.catalog.find(
        (item) => item.id !== exceptId && catalogKey(item.name) === key,
    )
    if (clash) throw new Error(`Já existe "${clash.name}" no catálogo.`)
}

export function createCatalogExercise(
    input: CatalogExerciseInput,
): CatalogExercise {
    assertUniqueName(input.name)
    const exercise: CatalogExercise = {
        id: generateId(),
        name: input.name.trim(),
        muscleGroup: input.muscleGroup,
        equipment: cleanText(input.equipment),
        notes: cleanText(input.notes),
        createdAt: now(),
        updatedAt: now(),
    }
    cache.catalog.push(exercise)
    persist([
        upsertStatement(
            "exercise_catalog",
            catalogToRow(exercise, catalogKey(exercise.name)),
        ),
        ...relinkWorkouts(),
    ])
    return clone(exercise)
}

export function updateCatalogExercise(
    id: string,
    input: CatalogExerciseInput,
): CatalogExercise | null {
    const idx = cache.catalog.findIndex((item) => item.id === id)
    if (idx === -1) return null
    assertUniqueName(input.name, id)
    cache.catalog[idx] = {
        ...cache.catalog[idx],
        name: input.name.trim(),
        muscleGroup: input.muscleGroup,
        equipment: cleanText(input.equipment),
        notes: cleanText(input.notes),
        updatedAt: now(),
    }
    persist([
        upsertStatement(
            "exercise_catalog",
            catalogToRow(
                cache.catalog[idx],
                catalogKey(cache.catalog[idx].name),
            ),
        ),
        ...relinkWorkouts(),
    ])
    return clone(cache.catalog[idx])
}

export function deleteCatalogExercise(id: string): void {
    cache.catalog = cache.catalog.filter((item) => item.id !== id)
    // os treinos mantêm o exercício (o nome fica copiado); o banco só desvincula
    cache.workouts.forEach((workout) =>
        workout.exercises.forEach((exercise) => {
            if (exercise.catalogId === id) exercise.catalogId = undefined
        }),
    )
    persist([
        { sql: "DELETE FROM exercise_catalog WHERE id = ?1", params: [id] },
    ])
}

// ─── ChatSession ──────────────────────────────────────────────────────────────

function withMessages(session: ChatSession): ChatSession {
    return {
        ...clone(session),
        messages: clone(
            cache.messages.filter((m) => m.sessionId === session.id),
        ),
    }
}

export function getChatSessions(): ChatSession[] {
    return cache.sessions.map(withMessages)
}

export function createChatSession(title?: string): ChatSession {
    const session: ChatSession = {
        id: generateId(),
        createdAt: now(),
        updatedAt: now(),
        title: title ?? "Nova conversa",
        messages: [],
    }
    cache.sessions.push(session)
    persist([upsertStatement("chat_sessions", sessionToRow(session))])
    return clone(session)
}

export function renameChatSession(id: string, title: string): void {
    const session = cache.sessions.find((s) => s.id === id)
    if (!session) return
    session.title = title
    session.updatedAt = now()
    persist([upsertStatement("chat_sessions", sessionToRow(session))])
}

export function deleteChatSession(id: string): void {
    cache.sessions = cache.sessions.filter((s) => s.id !== id)
    cache.messages = cache.messages.filter((m) => m.sessionId !== id)
    persist([{ sql: "DELETE FROM chat_sessions WHERE id = ?1", params: [id] }])
}

// ─── ChatMessage ──────────────────────────────────────────────────────────────

export function getMessages(sessionId?: string): ChatMessage[] {
    const messages = sessionId
        ? cache.messages.filter((m) => m.sessionId === sessionId)
        : cache.messages
    return clone(messages)
}

export function addMessage(
    data: Pick<ChatMessage, "role" | "content" | "sessionId"> &
        Partial<Pick<ChatMessage, "contextUsed" | "modelUsed">>,
): ChatMessage {
    const message: ChatMessage = {
        id: generateId(),
        createdAt: now(),
        role: data.role,
        content: data.content,
        contextUsed: data.contextUsed,
        modelUsed: data.modelUsed,
        sessionId: data.sessionId,
    }
    cache.messages.push(message)

    const statements: SqlStatement[] = [
        upsertStatement("chat_messages", messageToRow(message)),
    ]

    // atualiza o updatedAt da sessão
    const session = cache.sessions.find((s) => s.id === data.sessionId)
    if (session) {
        session.updatedAt = now()
        statements.push(upsertStatement("chat_sessions", sessionToRow(session)))
    }

    persist(statements)
    return clone(message)
}
