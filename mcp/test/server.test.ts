import { InMemoryTransport } from "@modelcontextprotocol/server"
import { readFileSync, mkdtempSync, rmSync } from "node:fs"
import { Client } from "@modelcontextprotocol/client"
import { afterEach, test } from "node:test"
import { DatabaseSync } from "node:sqlite"
import assert from "node:assert/strict"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
    SCHEMA_VERSION,
    defaultDatabasePath,
    openDatabase,
} from "../src/database"
import { createServer } from "../src/server"

// O schema vem do próprio backend, para o teste quebrar se ele mudar.
const rust = readFileSync("src-tauri/src/db.rs", "utf8")
const SCHEMA = /const SCHEMA: &str = "([^"]+)";/.exec(rust)![1]

const cleanups: (() => unknown)[] = []

afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

function createDatabaseFile(): string {
    const directory = mkdtempSync(join(tmpdir(), "training-copilot-mcp-"))
    cleanups.push(() => rmSync(directory, { recursive: true, force: true }))
    const path = join(directory, "training-copilot.db")
    const db = new DatabaseSync(path)
    db.exec(`${SCHEMA}; PRAGMA user_version = ${SCHEMA_VERSION};`)
    db.close()
    return path
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Result = any

async function connect() {
    const db = openDatabase(createDatabaseFile())
    cleanups.push(() => db.close())
    const [serverSide, clientSide] = InMemoryTransport.createLinkedPair()
    await createServer(db, "test").connect(serverSide)
    const client = new Client({ name: "test", version: "1" })
    await client.connect(clientSide)
    cleanups.push(() => client.close())

    const call = async (
        name: string,
        args: Record<string, unknown> = {},
    ): Promise<Result> => {
        const result = await client.callTool({ name, arguments: args })
        assert.ok(!result.isError, `${name}: ${JSON.stringify(result.content)}`)
        return result.structuredContent
    }
    const fails = async (
        name: string,
        args: Record<string, unknown>,
        expected: RegExp,
    ): Promise<void> => {
        const result = await client.callTool({ name, arguments: args })
        assert.ok(result.isError, `${name} deveria falhar`)
        assert.match(JSON.stringify(result.content), expected)
    }

    return { db, client, call, fails }
}

const PUSH = {
    name: "Treino A",
    performedAt: "2026-03-02",
    durationMinutes: 60,
    exercises: [
        {
            name: "Supino reto",
            sets: [
                { reps: 8, weightKg: 60 },
                { reps: 6, weightKg: 70 },
            ],
        },
        { name: "Tríceps corda", sets: [{ reps: 12, weightKg: 25 }] },
    ],
}

test("a versão do schema acompanha o backend", () => {
    const version = /const SCHEMA_VERSION: i64 = (\d+);/.exec(rust)![1]
    assert.equal(SCHEMA_VERSION, Number(version))
})

test("o caminho padrão segue o app_data_dir do Tauri", () => {
    assert.equal(
        defaultDatabasePath({ TRAINING_COPILOT_DB_PATH: "x.db" }),
        "x.db",
    )
    assert.equal(
        defaultDatabasePath({ APPDATA: "roaming" }, "win32"),
        join("roaming", "dev.marcuth.training-copilot", "training-copilot.db"),
    )
    assert.equal(
        defaultDatabasePath({ XDG_DATA_HOME: "data" }, "linux"),
        join("data", "dev.marcuth.training-copilot", "training-copilot.db"),
    )
    assert.match(defaultDatabasePath({}, "darwin"), /Application Support/)
})

test("não cria banco nem aceita outra versão de schema", () => {
    const path = createDatabaseFile()
    assert.throws(() => openDatabase(`${path}.missing`), /não encontrado/)
    const db = new DatabaseSync(path)
    db.exec("PRAGMA user_version = 99")
    db.close()
    assert.throws(() => openDatabase(path), /versão 99/)
})

test("as ferramentas são anotadas e não expõem provedores", async () => {
    const { client } = await connect()
    const { tools } = await client.listTools()
    assert.equal(tools.length, 20)
    for (const tool of tools) {
        assert.doesNotMatch(tool.name, /provider|setting|chat/)
        assert.equal(
            typeof tool.annotations?.readOnlyHint,
            "boolean",
            tool.name,
        )
    }
})

test("registra peso diário sem duplicar e cria/edita anotações de alimentação", async () => {
    const { call, db } = await connect()
    const firstWeight = await call("log_body_weight", {
        date: "2026-12-12",
        weightKg: 72.4,
    })
    const correctedWeight = await call("log_body_weight", {
        date: "2026-12-12",
        weightKg: 72.2,
    })
    assert.equal(correctedWeight.weightKg, 72.2)
    assert.equal(
        db.prepare("SELECT COUNT(*) AS count FROM body_weight_entries").get()
            ?.count,
        1,
    )
    assert.equal(firstWeight.date, "2026-12-12")

    const food = await call("log_food_entry", {
        description: "Arroz, feijão e frango",
        recordedAt: "2026-12-12T12:30",
    })
    const updated = await call("update_food_entry", {
        entryId: food.id,
        description: "Arroz, feijão, frango e salada",
    })
    assert.equal(updated.description, "Arroz, feijão, frango e salada")
    const listed = await call("list_food_entries", { from: "2026-12-12" })
    assert.equal(listed.entries.length, 1)
})

test("registra, lê, edita e exclui um treino", async () => {
    const { call, fails, db } = await connect()
    const logged = await call("log_workout", PUSH)
    assert.equal(logged.exercises.length, 2)
    assert.equal(logged.totalSets, 3)
    assert.equal(logged.volumeKg, 60 * 8 + 70 * 6 + 25 * 12)
    assert.equal(logged.exercises[0].sets[1].weightKg, 70)

    // data padrão: hoje
    const today = await call("log_workout", {
        name: "Hoje",
        exercises: [{ name: "Barra fixa", sets: [{ reps: 5, weightKg: 0 }] }],
    })
    assert.match(today.performedAt, /^\d{4}-\d{2}-\d{2}$/)

    const renamed = await call("update_workout", {
        workoutId: logged.id,
        name: "Treino A — Peito",
        notes: "pesado",
    })
    assert.equal(renamed.name, "Treino A — Peito")
    assert.equal(renamed.durationMinutes, 60)
    assert.equal(renamed.exercises.length, 2)
    assert.equal(renamed.createdAt, logged.createdAt)

    const replaced = await call("update_workout", {
        workoutId: logged.id,
        durationMinutes: null,
        notes: "",
        exercises: [{ name: "Crucifixo", sets: [{ reps: 15, weightKg: 12 }] }],
    })
    assert.equal(replaced.durationMinutes, undefined)
    assert.equal(replaced.notes, undefined)
    assert.deepEqual(
        replaced.exercises.map((exercise: Result) => exercise.name),
        ["Crucifixo"],
    )
    assert.equal(
        db.prepare("SELECT COUNT(*) AS n FROM workout_sets").get()?.n,
        2,
    )

    const listed = await call("list_workouts")
    assert.equal(listed.total, 2)
    assert.equal(listed.workouts[0].name, "Hoje")

    await call("delete_workout", { workoutId: logged.id })
    assert.equal(
        db.prepare("SELECT COUNT(*) AS n FROM workout_exercises").get()?.n,
        1,
    )
    await fails("get_workout", { workoutId: logged.id }, /não encontrado/)
    await fails("delete_workout", { workoutId: logged.id }, /não encontrado/)
})

test("valida os dados do treino", async () => {
    const { call, fails } = await connect()
    await fails("log_workout", { ...PUSH, name: "  " }, /nome/)
    await fails("log_workout", { ...PUSH, performedAt: "02/03/2026" }, /./)
    await fails("log_workout", { ...PUSH, performedAt: "2026-13-45" }, /./)
    await fails("log_workout", { ...PUSH, exercises: [] }, /./)
    await fails(
        "log_workout",
        { ...PUSH, exercises: [{ name: "Supino", sets: [] }] },
        /./,
    )
    await fails(
        "log_workout",
        {
            ...PUSH,
            exercises: [{ name: "Supino", sets: [{ reps: 0, weightKg: 10 }] }],
        },
        /./,
    )
    await fails(
        "log_workout",
        {
            ...PUSH,
            exercises: [{ name: "Supino", sets: [{ reps: 5, weightKg: -1 }] }],
        },
        /./,
    )
    assert.equal((await call("list_workouts")).total, 0)
})

test("consulta histórico, exercícios e estatísticas", async () => {
    const { call } = await connect()
    await call("log_workout", PUSH)
    await call("log_workout", {
        name: "Treino A",
        performedAt: "2026-03-09",
        exercises: [{ name: "supino RETO", sets: [{ reps: 8, weightKg: 65 }] }],
    })
    await call("log_workout", {
        name: "Pernas",
        performedAt: "2026-03-05",
        exercises: [
            { name: "Agachamento", sets: [{ reps: 5, weightKg: 100 }] },
        ],
    })

    const history = await call("get_exercise_history", {
        exercise: "Supino Reto",
    })
    assert.equal(history.totalSessions, 2)
    assert.equal(history.sessions[0].performedAt, "2026-03-09")
    assert.equal(history.sessions[1].sets.length, 2)

    const filtered = await call("list_workouts", {
        exercise: "agachamento",
        from: "2026-03-01",
        to: "2026-03-31",
    })
    assert.deepEqual(
        filtered.workouts.map((workout: Result) => workout.name),
        ["Pernas"],
    )
    assert.equal((await call("list_workouts", { limit: 1 })).returned, 1)

    const { exercises } = await call("list_exercises")
    const bench = exercises.find((item: Result) => /supino/i.test(item.name))
    assert.equal(bench.sessions, 2)
    assert.equal(bench.maxWeightKg, 70)
    assert.equal(exercises.length, 3)

    const stats = await call("get_stats")
    assert.equal(stats.totalWorkouts, 3)
    assert.equal(stats.firstWorkoutAt, "2026-03-02")
    assert.equal(stats.lastWorkoutAt, "2026-03-09")
})

const TEXT_EXAMPLE = `Peck deck: 3 séries de 12 X 40kg
Remada máquina: 3 séries de 12 X 50kg
Mesa flexora: 2 séries de 12 X 26kg, 1 série de 8 x 26kg (falha)
Desenvolvimento: 2 séries 40kg X 12
Rosca alternada: 1 série de 10 x 8kg (unilateral), 1 série de 11 X 8kg
Cadeira extensora: 3 séries de 80kg X 12
Tríceps (unilateral): 2 séries de 5kg X 10
Prancha: 2 séries de 1m`

test("registra um treino a partir de texto livre", async () => {
    const { call, fails, db } = await connect()

    const preview = await call("log_workout_from_text", {
        text: TEXT_EXAMPLE,
        dryRun: true,
    })
    assert.equal(preview.dryRun, true)
    assert.equal(preview.workout.exercises.length, 8)
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM workouts").get()?.n, 0)

    const logged = await call("log_workout_from_text", {
        text: TEXT_EXAMPLE,
        name: "Treino de máquinas",
        performedAt: "2026-03-02",
    })
    assert.equal(logged.name, "Treino de máquinas")
    assert.equal(logged.performedAt, "2026-03-02")
    assert.equal(logged.exercises.length, 8)
    assert.equal(logged.totalSets, 3 + 3 + 3 + 2 + 2 + 3 + 2 + 2)

    const byName = (name: string): Result =>
        logged.exercises.find((exercise: Result) => exercise.name === name)
    const mesa = byName("Mesa flexora").sets
    assert.equal(mesa.length, 3)
    assert.equal(mesa[2].reps, 8)
    assert.equal(mesa[2].toFailure, true)
    assert.equal(mesa[0].toFailure, undefined)
    assert.deepEqual(
        byName("Rosca alternada").sets.map((set: Result) => set.unilateral),
        [true, undefined],
    )
    assert.equal(byName("Tríceps").sets[1].unilateral, true)
    const prancha = byName("Prancha").sets[0]
    assert.equal(prancha.durationSeconds, 60)
    assert.equal(prancha.reps, undefined)
    // 3×12×40 + 3×12×50 + (2×12+8)×26 + 2×12×40 + (10+11)×8 + 3×12×80 + 2×10×5
    assert.equal(logged.volumeKg, 1440 + 1800 + 832 + 960 + 168 + 2880 + 100)

    // o que foi gravado volta igual na leitura
    const read = await call("get_workout", { workoutId: logged.id })
    assert.deepEqual(read.exercises, logged.exercises)

    await fails(
        "log_workout_from_text",
        { text: "Supino: 3 séries de 10 x 60kg\nlinha sem sentido" },
        /Nada foi gravado.*linha 2/,
    )
    await fails(
        "log_workout_from_text",
        { text: "Data: 05/03/2026" },
        /Nenhum exercício/,
    )
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM workouts").get()?.n, 1)
})

test("o catálogo vincula os exercícios dos treinos pelo nome", async () => {
    const { call, fails, db } = await connect()

    const bench = await call("create_catalog_exercise", {
        name: "Supino reto",
        muscleGroup: "Peito",
        equipment: "Barra",
    })
    assert.equal(bench.muscleGroup, "Peito")
    await fails(
        "create_catalog_exercise",
        { name: "  SUPINO  reto ", muscleGroup: "Peito" },
        /Já existe/,
    )
    await fails(
        "create_catalog_exercise",
        { name: "X", muscleGroup: "Orelha" },
        /./,
    )

    // vínculo ignora acento, maiúsculas e espaços; o resto fica sem vínculo
    const logged = await call("log_workout_from_text", {
        text: "supino RETO: 3 séries de 10 x 60kg\nRoscas especiais: 3 séries de 10 x 10kg",
    })
    const [first, second] = logged.exercises
    assert.equal(first.catalogId, bench.id)
    assert.equal(first.muscleGroup, "Peito")
    assert.equal(second.catalogId, undefined)

    // criar no catálogo depois liga o que já estava registrado
    const curl = await call("create_catalog_exercise", {
        name: "Roscas Especiais",
        muscleGroup: "Bíceps",
    })
    const read = await call("get_workout", { workoutId: logged.id })
    assert.equal(read.exercises[1].catalogId, curl.id)
    assert.equal(read.exercises[1].muscleGroup, "Bíceps")

    // renomear desliga quem não bate mais com o nome
    await call("update_catalog_exercise", {
        exerciseId: bench.id,
        name: "Supino com barra",
        equipment: "",
    })
    const renamed = await call("get_workout", { workoutId: logged.id })
    assert.equal(renamed.exercises[0].catalogId, undefined)
    assert.equal(renamed.exercises[1].catalogId, curl.id)

    // apagar mantém o exercício no treino
    await call("delete_catalog_exercise", { exerciseId: curl.id })
    const after = await call("get_workout", { workoutId: logged.id })
    assert.equal(after.exercises[1].name, "Roscas especiais")
    assert.equal(after.exercises[1].catalogId, undefined)
    assert.equal(
        db.prepare("SELECT COUNT(*) AS n FROM workout_exercises").get()?.n,
        2,
    )
    await fails(
        "delete_catalog_exercise",
        { exerciseId: curl.id },
        /não encontrado/,
    )

    const listed = await call("list_catalog", { query: "supino" })
    assert.deepEqual(
        listed.exercises.map((item: Result) => item.name),
        ["Supino com barra"],
    )
    assert.equal(
        (await call("list_catalog", { muscleGroup: "Costas" })).exercises
            .length,
        0,
    )
})
