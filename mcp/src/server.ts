import { McpServer, type CallToolResult } from "@modelcontextprotocol/server"
import type { DatabaseSync } from "node:sqlite"
import { randomUUID } from "node:crypto"
import { z } from "zod"

import {
    computeStats,
    exerciseHistory,
    estimatedOneRepMax,
    formatDate,
    sortNewestFirst,
    summarizeExercises,
    todayDate,
    workoutFromInput,
    workoutSetCount,
    workoutToInput,
    workoutVolume,
    normalizeName,
} from "../../src/lib/workouts"
import {
    DATE_PATTERN,
    exerciseSchema,
    workoutSchema,
    type WorkoutInput,
} from "../../src/schemas/workout"
import {
    foodEntryInputSchema,
    normalizeLocalDateTime,
    localDateTime,
} from "../../src/schemas/wellness"
import { MUSCLE_GROUPS, catalogExerciseSchema } from "../../src/schemas/catalog"
import { saveWorkoutStatements } from "../../src/lib/db/workout-statements"
import { relinkStatements } from "../../src/lib/db/workout-statements"
import { catalogToRow, rowToCatalog } from "../../src/lib/db/rows"
import { catalogKey, relinkChanges } from "../../src/lib/catalog"
import { workoutInputFromText } from "../../src/lib/workout-text"
import type { CatalogExercise, Workout } from "../../src/types"
import { assembleWorkouts } from "../../src/lib/db/rows"
import { run, select, transaction } from "./database"
import { insert } from "./database"

// Provedores de IA (que guardam chaves de API), conversas e configurações
// ficam fora do MCP de propósito.

const INSTRUCTIONS = `Servidor do Training Copilot: o registro de treinos de musculação do usuário.
- Se o usuário colar um treino em texto (uma linha por exercício, ex.: "Supino: 3 séries de 12 x 40kg, 1 série de 8 x 40kg (falha)"), use log_workout_from_text com o texto exatamente como veio. Com dryRun: true você só confere a interpretação, sem gravar. Se vierem linhas não interpretadas, mostre-as ao usuário ou registre esses exercícios com log_workout.
- Para registrar um treino já estruturado use log_workout; cargas em quilos (0 = peso do corpo) e datas no formato AAAA-MM-DD.
- Consulte o histórico com list_workouts, get_workout, get_exercise_history e get_stats antes de opinar ou sugerir cargas.
- O catálogo (list_catalog) guarda os exercícios com grupo muscular; ao registrar um treino, o exercício é ligado ao do catálogo que tem o mesmo nome (sem acento nem maiúsculas). Prefira os nomes do catálogo em vez de criar variações; crie exercícios novos com create_catalog_exercise (peça o grupo muscular ao usuário se não for óbvio).
- Use list_exercises para ver o histórico por exercício (frequência, carga máxima, 1RM).
- Use list_body_weight_entries para consultar pesos e log_body_weight para registrar ou corrigir o peso de um dia (um por dia). Só grave quando solicitado; peso em kg e data local AAAA-MM-DD.
- Use list_food_entries para consultar anotações e log_food_entry para registrar a descrição do que o usuário comeu. Sem calorias, macros ou categorias; a data e hora são locais e podem ser informadas.
- Antes de apagar um registro de peso ou alimentação, confirme explicitamente com o usuário; atualizar uma descrição só quando solicitado.
- update_workout com exercises substitui TODOS os exercícios do treino; antes de editar ou excluir um treino, confirme com o usuário.
- Escreva em português do Brasil, a não ser que o usuário peça outro idioma.
- Não invente cargas, repetições ou datas; se faltar informação, pergunte.`

const MAX_LIMIT = 200

function reply(result: object): CallToolResult {
    return {
        content: [{ type: "text", text: JSON.stringify(result) }],
        structuredContent: result as Record<string, unknown>,
    }
}

function readOnly(title: string) {
    return { title, readOnlyHint: true, openWorldHint: false }
}

/** `destructive` marca o que sobrescreve ou apaga, para o cliente confirmar. */
function writes(title: string, destructive: boolean) {
    return {
        title,
        readOnlyHint: false,
        destructiveHint: destructive,
        openWorldHint: false,
    }
}

function loadWorkouts(db: DatabaseSync, where = "", params: string[] = []) {
    const workoutRows = select(
        db,
        `SELECT * FROM workouts ${where} ORDER BY performed_at, created_at`,
        params,
    )
    if (workoutRows.length === 0) return []

    return assembleWorkouts(
        workoutRows,
        select(db, "SELECT * FROM workout_exercises ORDER BY rowid"),
        select(db, "SELECT * FROM workout_sets ORDER BY rowid"),
    )
}

function loadCatalog(db: DatabaseSync): CatalogExercise[] {
    return select(db, "SELECT * FROM exercise_catalog ORDER BY name_key").map(
        rowToCatalog,
    )
}

function findCatalogItem(db: DatabaseSync, id: string): CatalogExercise {
    const item = loadCatalog(db).find((exercise) => exercise.id === id)
    if (!item) throw new Error("Exercício não encontrado. Veja list_catalog.")
    return item
}

/** Reaplica o vínculo por nome entre os treinos e o catálogo; use dentro de uma transação. */
function relink(db: DatabaseSync): void {
    run(db, relinkStatements(relinkChanges(loadWorkouts(db), loadCatalog(db))))
}

function assertFreeName(
    db: DatabaseSync,
    name: string,
    exceptId?: string,
): void {
    const clash = loadCatalog(db).find(
        (item) =>
            item.id !== exceptId && catalogKey(item.name) === catalogKey(name),
    )
    if (clash) throw new Error(`Já existe "${clash.name}" no catálogo.`)
}

function findWorkout(db: DatabaseSync, id: string): Workout {
    const [workout] = loadWorkouts(db, "WHERE id = ?", [id])
    if (!workout) throw new Error("Treino não encontrado. Veja list_workouts.")
    return workout
}

function summary(workout: Workout) {
    return {
        id: workout.id,
        name: workout.name,
        performedAt: workout.performedAt,
        durationMinutes: workout.durationMinutes,
        exercises: workout.exercises.map((exercise) => exercise.name),
        totalSets: workoutSetCount(workout),
        volumeKg: Math.round(workoutVolume(workout)),
    }
}

function details(db: DatabaseSync, workout: Workout) {
    const catalog = loadCatalog(db)
    return {
        ...workout,
        exercises: workout.exercises.map((exercise) => ({
            ...exercise,
            muscleGroup: catalog.find((item) => item.id === exercise.catalogId)
                ?.muscleGroup,
        })),
        totalSets: workoutSetCount(workout),
        volumeKg: Math.round(workoutVolume(workout)),
    }
}

const date = z
    .string()
    .regex(DATE_PATTERN, "Use o formato AAAA-MM-DD")
    .describe("data no formato AAAA-MM-DD")

const workoutFields = {
    name: workoutSchema.shape.name.describe("nome do treino"),
    performedAt: date
        .optional()
        .describe("data do treino (AAAA-MM-DD); padrão: hoje"),
    durationMinutes:
        workoutSchema.shape.durationMinutes.describe("duração em minutos"),
    notes: workoutSchema.shape.notes.describe("observações gerais"),
    exercises: workoutSchema.shape.exercises.describe(
        "exercícios na ordem em que foram feitos; cada série tem reps e weightKg (kg)",
    ),
}

export function createServer(db: DatabaseSync, version: string): McpServer {
    const server = new McpServer(
        { name: "training-copilot", title: "Training Copilot", version },
        { instructions: INSTRUCTIONS },
    )

    server.registerTool(
        "list_body_weight_entries",
        {
            description:
                "Lista registros de peso em jejum em kg, do mais recente ao mais antigo.",
            inputSchema: z.object({
                from: date.optional(),
                to: date.optional(),
            }),
            annotations: readOnly("Consultar pesos"),
        },
        ({ from, to }) => {
            const rows = select(
                db,
                "SELECT * FROM body_weight_entries ORDER BY date DESC",
            ).filter(
                (row) =>
                    (!from || String(row.date) >= from) &&
                    (!to || String(row.date) <= to),
            )
            return reply({
                entries: rows.map((row) => ({
                    id: row.id,
                    date: row.date,
                    weightKg: row.weight_kg,
                })),
            })
        },
    )

    server.registerTool(
        "log_body_weight",
        {
            description:
                "Registra ou corrige o peso em jejum de uma data. Existe no máximo um registro por dia; a chamada no mesmo dia substitui o peso anterior.",
            inputSchema: z.object({
                date: date.optional(),
                weightKg: z.number().positive().max(999),
            }),
            annotations: writes("Registrar peso", false),
        },
        ({ date: entryDate, weightKg }) => {
            const dateValue = entryDate ?? todayDate()
            const now = new Date().toISOString()
            const existing = select(
                db,
                "SELECT id, created_at FROM body_weight_entries WHERE date = ?",
                [dateValue],
            )[0]
            const id = String(existing?.id ?? randomUUID())
            const saved = transaction(db, () =>
                db
                    .prepare(
                        "INSERT INTO body_weight_entries (id,date,weight_kg,created_at,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(date) DO UPDATE SET weight_kg=excluded.weight_kg,updated_at=excluded.updated_at RETURNING id",
                    )
                    .get(
                        id,
                        dateValue,
                        weightKg,
                        String(existing?.created_at ?? now),
                        now,
                    ),
            ) as { id: string }
            return reply({ ok: true, id: saved.id, date: dateValue, weightKg })
        },
    )

    server.registerTool(
        "delete_body_weight_entry",
        {
            description:
                "Apaga um registro de peso pelo ID retornado na listagem. Exige pedido explícito do usuário.",
            inputSchema: z.object({ entryId: z.string().min(1) }),
            annotations: writes("Apagar peso", true),
        },
        ({ entryId }) => {
            const result = db
                .prepare("DELETE FROM body_weight_entries WHERE id = ?")
                .run(entryId)
            if (Number(result.changes) === 0)
                throw new Error("Registro de peso não encontrado.")
            return reply({ ok: true, deleted: entryId })
        },
    )

    server.registerTool(
        "list_food_entries",
        {
            description:
                "Lista anotações de alimentação, mais recentes primeiro.",
            inputSchema: z.object({
                from: date.optional(),
                to: date.optional(),
                limit: z.number().int().min(1).max(MAX_LIMIT).optional(),
            }),
            annotations: readOnly("Consultar alimentação"),
        },
        ({ from, to, limit }) => {
            const rows = select(
                db,
                "SELECT * FROM food_entries ORDER BY recorded_at DESC",
            )
                .filter((row) => {
                    const day = String(row.recorded_at).slice(0, 10)
                    return (!from || day >= from) && (!to || day <= to)
                })
                .slice(0, limit ?? 50)
            return reply({
                entries: rows.map((row) => ({
                    id: row.id,
                    description: row.description,
                    recordedAt: row.recorded_at,
                })),
            })
        },
    )

    server.registerTool(
        "log_food_entry",
        {
            description:
                "Anota o que o usuário comeu em texto livre, sem cálculos nem categorias.",
            inputSchema: z.object({
                description: z.string().trim().min(1).max(2000),
                recordedAt: z.string().optional(),
            }),
            annotations: writes("Anotar alimentação", false),
        },
        ({ description, recordedAt }) => {
            const entry = foodEntryInputSchema.parse({
                description,
                recordedAt: normalizeLocalDateTime(
                    recordedAt ?? localDateTime(),
                ),
            })
            const id = randomUUID()
            const now = new Date().toISOString()
            transaction(db, () => {
                db.prepare(
                    "INSERT INTO food_entries (id,description,recorded_at,created_at,updated_at) VALUES (?,?,?,?,?)",
                ).run(id, entry.description, entry.recordedAt, now, now)
            })
            return reply({
                ok: true,
                id,
                description: entry.description,
                recordedAt: entry.recordedAt,
            })
        },
    )

    server.registerTool(
        "update_food_entry",
        {
            description: "Edita uma anotação existente de alimentação pelo ID.",
            inputSchema: z.object({
                entryId: z.string().min(1),
                description: z.string().trim().min(1).max(2000).optional(),
                recordedAt: z.string().optional(),
            }),
            annotations: writes("Editar alimentação", true),
        },
        ({ entryId, description, recordedAt }) => {
            const existing = select(
                db,
                "SELECT * FROM food_entries WHERE id = ?",
                [entryId],
            )[0]
            if (!existing)
                throw new Error("Registro de alimentação não encontrado.")
            const next = foodEntryInputSchema.parse({
                description: description ?? existing.description,
                recordedAt: normalizeLocalDateTime(
                    recordedAt ?? String(existing.recorded_at),
                ),
            })
            const updatedAt = new Date().toISOString()
            db.prepare(
                "UPDATE food_entries SET description = ?, recorded_at = ?, updated_at = ? WHERE id = ?",
            ).run(next.description, next.recordedAt, updatedAt, entryId)
            return reply({ ok: true, id: entryId, ...next })
        },
    )

    server.registerTool(
        "delete_food_entry",
        {
            description:
                "Apaga uma anotação de alimentação pelo ID. Exige pedido explícito do usuário.",
            inputSchema: z.object({ entryId: z.string().min(1) }),
            annotations: writes("Apagar alimentação", true),
        },
        ({ entryId }) => {
            const result = db
                .prepare("DELETE FROM food_entries WHERE id = ?")
                .run(entryId)
            if (Number(result.changes) === 0)
                throw new Error("Registro de alimentação não encontrado.")
            return reply({ ok: true, deleted: entryId })
        },
    )

    server.registerTool(
        "list_workouts",
        {
            description:
                "Lista os treinos, do mais recente para o mais antigo, em resumo. Use get_workout para ver as séries.",
            inputSchema: z.object({
                from: date.optional().describe("a partir desta data"),
                to: date.optional().describe("até esta data"),
                exercise: z
                    .string()
                    .optional()
                    .describe("só treinos que incluem este exercício"),
                limit: z
                    .number()
                    .int()
                    .min(1)
                    .max(MAX_LIMIT)
                    .optional()
                    .describe(`padrão 20, máximo ${MAX_LIMIT}`),
            }),
            annotations: readOnly("Listar treinos"),
        },
        ({ from, to, exercise, limit }) => {
            const wanted = exercise ? normalizeName(exercise) : null
            const workouts = sortNewestFirst(loadWorkouts(db)).filter(
                (workout) =>
                    (!from || workout.performedAt >= from) &&
                    (!to || workout.performedAt <= to) &&
                    (!wanted ||
                        workout.exercises.some(
                            (item) => normalizeName(item.name) === wanted,
                        )),
            )
            const limited = workouts.slice(0, limit ?? 20)
            return reply({
                total: workouts.length,
                returned: limited.length,
                workouts: limited.map(summary),
            })
        },
    )

    server.registerTool(
        "get_workout",
        {
            description:
                "Retorna um treino completo, com exercícios, séries, repetições e cargas.",
            inputSchema: z.object({ workoutId: z.string() }),
            annotations: readOnly("Ver treino"),
        },
        ({ workoutId }) => reply(details(db, findWorkout(db, workoutId))),
    )

    server.registerTool(
        "log_workout",
        {
            description:
                "Registra um treino novo com seus exercícios e séries.",
            inputSchema: z.object(workoutFields),
            annotations: writes("Registrar treino", false),
        },
        ({ performedAt, ...fields }) => {
            const input: WorkoutInput = workoutSchema.parse({
                ...fields,
                performedAt: performedAt ?? todayDate(),
            })
            const workout = workoutFromInput(input, undefined, loadCatalog(db))
            transaction(db, () => run(db, saveWorkoutStatements(workout)))
            return reply(details(db, findWorkout(db, workout.id)))
        },
    )

    server.registerTool(
        "log_workout_from_text",
        {
            description:
                'Registra um treino a partir de texto livre, uma linha por exercício: "Supino: 3 séries de 12 x 40kg", "Mesa flexora: 2 séries de 12 x 26kg, 1 série de 8 x 26kg (falha)", "Desenvolvimento: 2 séries 40kg x 12", "Tríceps (unilateral): 2 séries de 5kg x 10", "Prancha: 2 séries de 1m". Entende séries, repetições, carga em kg, duração (1m, 45s, 1m30) e as marcas (falha) e (unilateral). Linhas opcionais: "Treino: nome", "Data: DD/MM/AAAA", "Duração: 60 min", "Obs: texto". Se alguma linha não for entendida, nada é gravado e as linhas são devolvidas; com dryRun: true só mostra a interpretação.',
            inputSchema: z.object({
                text: z
                    .string()
                    .trim()
                    .min(1, "O texto está vazio")
                    .describe("o treino como o usuário escreveu"),
                name: z.string().trim().min(1).optional(),
                performedAt: date
                    .optional()
                    .describe(
                        "data do treino (AAAA-MM-DD); vale mais que a do texto; padrão: hoje",
                    ),
                dryRun: z
                    .boolean()
                    .optional()
                    .describe("só interpretar, sem gravar"),
            }),
            annotations: writes("Registrar treino a partir de texto", false),
        },
        ({ text, name, performedAt, dryRun }) => {
            const { input, unparsed } = workoutInputFromText(text, {
                name,
                performedAt,
            })
            if (unparsed.length > 0) {
                throw new Error(
                    `Nada foi gravado: ${unparsed.length} linha(s) não entendida(s): ${unparsed
                        .map(
                            (item) =>
                                `linha ${item.line} "${item.text}" (${item.reason})`,
                        )
                        .join("; ")}. Corrija o texto ou use log_workout.`,
                )
            }
            if (input.exercises.length === 0) {
                throw new Error("Nenhum exercício encontrado no texto.")
            }

            const parsed = workoutSchema.parse(input)
            if (dryRun) return reply({ dryRun: true, workout: parsed })

            const workout = workoutFromInput(parsed, undefined, loadCatalog(db))
            transaction(db, () => run(db, saveWorkoutStatements(workout)))
            return reply(details(db, findWorkout(db, workout.id)))
        },
    )

    server.registerTool(
        "update_workout",
        {
            description:
                "Edita os campos informados de um treino; os demais são mantidos. Com exercises, TODOS os exercícios e séries são substituídos. Texto vazio limpa as observações; durationMinutes null remove a duração.",
            inputSchema: z.object({
                workoutId: z.string(),
                name: workoutFields.name.optional(),
                performedAt: workoutFields.performedAt,
                durationMinutes: z
                    .number()
                    .int()
                    .min(1)
                    .max(1440)
                    .nullable()
                    .optional(),
                notes: workoutFields.notes,
                exercises: z.array(exerciseSchema).min(1).optional(),
            }),
            annotations: writes("Editar treino", true),
        },
        ({ workoutId, durationMinutes, ...changes }) => {
            const workout = transaction(db, () => {
                const current = findWorkout(db, workoutId)
                const merged = workoutToInput(current)
                if (changes.name !== undefined) merged.name = changes.name
                if (changes.performedAt)
                    merged.performedAt = changes.performedAt
                if (changes.notes !== undefined) merged.notes = changes.notes
                if (changes.exercises) merged.exercises = changes.exercises
                if (durationMinutes !== undefined) {
                    merged.durationMinutes = durationMinutes ?? undefined
                }

                const updated = workoutFromInput(
                    workoutSchema.parse(merged),
                    { id: current.id, createdAt: current.createdAt },
                    loadCatalog(db),
                )
                run(db, saveWorkoutStatements(updated))
                return updated
            })
            return reply(details(db, findWorkout(db, workout.id)))
        },
    )

    server.registerTool(
        "delete_workout",
        {
            description:
                "Exclui um treino e suas séries. Não dá para desfazer.",
            inputSchema: z.object({ workoutId: z.string() }),
            annotations: writes("Excluir treino", true),
        },
        ({ workoutId }) => {
            const workout = findWorkout(db, workoutId)
            // exercícios e séries saem em cascata
            db.prepare("DELETE FROM workouts WHERE id = ?").run(workoutId)
            return reply({ deleted: summary(workout) })
        },
    )

    server.registerTool(
        "list_catalog",
        {
            description:
                "Lista o catálogo de exercícios (nome, grupo muscular, equipamento). Os exercícios dos treinos são ligados a ele pelo nome. Use para escolher nomes já existentes ao registrar treinos.",
            inputSchema: z.object({
                muscleGroup: z.enum(MUSCLE_GROUPS).optional(),
                query: z
                    .string()
                    .optional()
                    .describe(
                        "parte do nome; maiúsculas e acentos são ignorados",
                    ),
            }),
            annotations: readOnly("Listar catálogo"),
        },
        ({ muscleGroup, query }) => {
            const term = query ? catalogKey(query) : null
            const items = loadCatalog(db).filter(
                (item) =>
                    (!muscleGroup || item.muscleGroup === muscleGroup) &&
                    (!term || catalogKey(item.name).includes(term)),
            )
            return reply({ muscleGroups: MUSCLE_GROUPS, exercises: items })
        },
    )

    server.registerTool(
        "create_catalog_exercise",
        {
            description:
                "Adiciona um exercício ao catálogo. Treinos já registrados com o mesmo nome passam a ser ligados a ele.",
            inputSchema: catalogExerciseSchema,
            annotations: writes("Criar exercício no catálogo", false),
        },
        (input) => {
            const id = transaction(db, () => {
                assertFreeName(db, input.name)
                const timestamp = new Date().toISOString()
                const exercise: CatalogExercise = {
                    id: crypto.randomUUID(),
                    name: input.name.trim(),
                    muscleGroup: input.muscleGroup,
                    equipment: input.equipment?.trim() || undefined,
                    notes: input.notes?.trim() || undefined,
                    createdAt: timestamp,
                    updatedAt: timestamp,
                }
                insert(
                    db,
                    "exercise_catalog",
                    catalogToRow(exercise, catalogKey(exercise.name)),
                )
                relink(db)
                return exercise.id
            })
            return reply(findCatalogItem(db, id))
        },
    )

    server.registerTool(
        "update_catalog_exercise",
        {
            description:
                "Edita o nome, o grupo, o equipamento ou as observações de um exercício do catálogo; o que não for enviado é mantido (texto vazio limpa). Os vínculos dos treinos são refeitos pelo nome.",
            inputSchema: z.object({
                exerciseId: z.string(),
                name: catalogExerciseSchema.shape.name.optional(),
                muscleGroup: catalogExerciseSchema.shape.muscleGroup.optional(),
                equipment: catalogExerciseSchema.shape.equipment,
                notes: catalogExerciseSchema.shape.notes,
            }),
            annotations: writes("Editar exercício do catálogo", true),
        },
        ({ exerciseId, name, muscleGroup, equipment, notes }) => {
            transaction(db, () => {
                const current = findCatalogItem(db, exerciseId)
                if (name) assertFreeName(db, name, exerciseId)
                const updated: CatalogExercise = {
                    ...current,
                    name: name ? name.trim() : current.name,
                    muscleGroup: muscleGroup ?? current.muscleGroup,
                    equipment:
                        equipment === undefined
                            ? current.equipment
                            : equipment.trim() || undefined,
                    notes:
                        notes === undefined
                            ? current.notes
                            : notes.trim() || undefined,
                    updatedAt: new Date().toISOString(),
                }
                insert(
                    db,
                    "exercise_catalog",
                    catalogToRow(updated, catalogKey(updated.name)),
                )
                relink(db)
            })
            return reply(findCatalogItem(db, exerciseId))
        },
    )

    server.registerTool(
        "delete_catalog_exercise",
        {
            description:
                "Remove um exercício do catálogo. Os treinos já registrados mantêm o exercício, só sem o vínculo. Não dá para desfazer.",
            inputSchema: z.object({ exerciseId: z.string() }),
            annotations: writes("Excluir exercício do catálogo", true),
        },
        ({ exerciseId }) => {
            const exercise = findCatalogItem(db, exerciseId)
            db.prepare("DELETE FROM exercise_catalog WHERE id = ?").run(
                exerciseId,
            )
            return reply({ deleted: exercise })
        },
    )

    server.registerTool(
        "list_exercises",
        {
            description:
                "Lista os exercícios já registrados com frequência, carga máxima e 1RM estimado (Epley).",
            inputSchema: z.object({}),
            annotations: readOnly("Listar exercícios"),
        },
        () =>
            reply({
                exercises: summarizeExercises(loadWorkouts(db)).map(
                    (exercise) => ({
                        ...exercise,
                        totalVolume: Math.round(exercise.totalVolume),
                        bestEstimatedOneRepMax: Math.round(
                            exercise.bestEstimatedOneRepMax,
                        ),
                    }),
                ),
            }),
    )

    server.registerTool(
        "get_exercise_history",
        {
            description:
                "Histórico de um exercício: cada vez em que foi feito, com as séries, da mais recente para a mais antiga. Maiúsculas e acentos são ignorados no nome.",
            inputSchema: z.object({
                exercise: z.string().trim().min(1),
                limit: z.number().int().min(1).max(MAX_LIMIT).optional(),
            }),
            annotations: readOnly("Histórico do exercício"),
        },
        ({ exercise, limit }) => {
            const sessions = exerciseHistory(loadWorkouts(db), exercise)
            const limited = sessions.slice(0, limit ?? 20)
            return reply({
                exercise,
                totalSessions: sessions.length,
                sessions: limited.map((session) => ({
                    workoutId: session.workoutId,
                    workoutName: session.workoutName,
                    performedAt: session.performedAt,
                    sets: session.sets.map((set) => ({
                        reps: set.reps,
                        weightKg: set.weightKg,
                        estimatedOneRepMax: Math.round(estimatedOneRepMax(set)),
                    })),
                })),
            })
        },
    )

    server.registerTool(
        "get_stats",
        {
            description:
                "Estatísticas gerais: total de treinos, séries, volume, frequência nos últimos 7 e 30 dias.",
            inputSchema: z.object({}),
            annotations: readOnly("Ver estatísticas"),
        },
        () => {
            const stats = computeStats(loadWorkouts(db))
            return reply({
                ...stats,
                totalVolume: Math.round(stats.totalVolume),
                today: todayDate(),
                lastWorkoutAtFormatted: stats.lastWorkoutAt
                    ? formatDate(stats.lastWorkoutAt)
                    : undefined,
            })
        },
    )

    return server
}
