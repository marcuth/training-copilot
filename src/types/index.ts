// ─── AI Provider & Settings ─────────────────────────────────────────────────

export interface AiProvider {
    id: string
    name: string
    baseUrl: string
    apiKey?: string
    defaultModel: string
    isDefault: boolean
    createdAt: string
    updatedAt: string
}

export interface AppSettings {
    id: string
    theme: "dark" | "light" | "system"
    activeModelId?: string
    activeProviderId?: string
    language: string
    /** O catálogo inicial de exercícios já foi criado */
    catalogSeeded?: boolean
    trainingPlan?: TrainingPlanItem[]
    nutritionPlan?: NutritionPlan
    firecrawlApiKey?: string
    firecrawlBaseUrl?: string
    webSearchEnabled?: boolean
    createdAt: string
    updatedAt: string
}

export interface TrainingPlanItem {
    id: string
    name: string
    plannedAt: string
    actualDate?: string
    completedAt?: string
}

export interface NutritionPlanItem {
    id: string
    name: string
    amount: string
    time: string
    completedDates?: string[]
}

export interface NutritionWaterEntry {
    id: string
    date: string
    amountMl: number
}

export interface NutritionPlan {
    waterGoalMl?: number
    items: NutritionPlanItem[]
    waterEntries: NutritionWaterEntry[]
}

export interface BodyWeightEntry {
    id: string
    /** Dia local, no formato AAAA-MM-DD. */
    date: string
    weightKg: number
    createdAt: string
    updatedAt: string
}

export interface FoodEntry {
    id: string
    description: string
    /** Data e hora local no formato AAAA-MM-DDTHH:mm. */
    recordedAt: string
    createdAt: string
    updatedAt: string
}

// ─── Catálogo de exercícios ─────────────────────────────────────────────────

export interface CatalogExercise {
    id: string
    name: string
    muscleGroup: string
    equipment?: string
    notes?: string
    createdAt: string
    updatedAt: string
}

// ─── Workouts ────────────────────────────────────────────────────────────────

export interface WorkoutSet {
    id: string
    /** Ausente em séries por tempo (ex.: prancha) */
    reps?: number
    /** Carga em quilos; 0 para exercícios com o peso do corpo */
    weightKg: number
    /** Duração da série, para exercícios isométricos ou por tempo */
    durationSeconds?: number
    /** Série levada até a falha */
    toFailure?: boolean
    /** Feita com um lado de cada vez (ou um só membro) */
    unilateral?: boolean
}

export interface WorkoutExercise {
    id: string
    name: string
    /** Exercício do catálogo ao qual este está vinculado (pelo nome) */
    catalogId?: string
    notes?: string
    sets: WorkoutSet[]
}

export interface Workout {
    id: string
    createdAt: string
    updatedAt: string
    name: string
    /** Data do treino, no formato AAAA-MM-DD */
    performedAt: string
    durationMinutes?: number
    notes?: string
    exercises: WorkoutExercise[]
}

// ─── Chat ─────────────────────────────────────────────────────────────────────

export interface ChatSession {
    id: string
    createdAt: string
    updatedAt: string
    title: string
    messages: ChatMessage[]
}

export interface ChatMessage {
    id: string
    createdAt: string
    role: "user" | "assistant" | "system"
    content: string
    contextUsed?: string
    modelUsed?: string
    sessionId: string
}
