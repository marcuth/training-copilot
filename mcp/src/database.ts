import { DatabaseSync, type SQLInputValue } from "node:sqlite"
import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

import {
    upsertStatement,
    type SqlRow,
    type SqlStatement,
    type SqlValue,
} from "../../src/lib/db/sqlite"

/** Precisa acompanhar SCHEMA_VERSION em src-tauri/src/db.rs (há um teste). */
export const SCHEMA_VERSION = 3

const APP_ID = "dev.marcuth.training-copilot"

/** O mesmo caminho do `app_data_dir` do Tauri. */
export function defaultDatabasePath(
    env: NodeJS.ProcessEnv = process.env,
    platform: NodeJS.Platform = process.platform,
): string {
    if (env.TRAINING_COPILOT_DB_PATH) return env.TRAINING_COPILOT_DB_PATH

    let base: string
    if (platform === "win32") {
        base = env.APPDATA || join(homedir(), "AppData", "Roaming")
    } else if (platform === "darwin") {
        base = join(homedir(), "Library", "Application Support")
    } else {
        base = env.XDG_DATA_HOME || join(homedir(), ".local", "share")
    }

    return join(base, APP_ID, "training-copilot.db")
}

/** Abre o banco do app. Nunca cria nem migra: o schema é responsabilidade do app. */
export function openDatabase(path: string): DatabaseSync {
    if (!existsSync(path)) {
        throw new Error(
            `Banco não encontrado em ${path}. Abra o Training Copilot ao menos uma vez ou defina TRAINING_COPILOT_DB_PATH.`,
        )
    }

    const db = new DatabaseSync(path)
    db.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;")

    const version = Number(
        db.prepare("PRAGMA user_version").get()?.user_version,
    )
    if (version !== SCHEMA_VERSION) {
        db.close()
        throw new Error(
            `O banco está na versão ${version} e este servidor MCP usa a versão ${SCHEMA_VERSION}. Atualize o app e o servidor MCP para a mesma release.`,
        )
    }

    return db
}

export function select(
    db: DatabaseSync,
    sql: string,
    params: SQLInputValue[] = [],
): SqlRow[] {
    return db.prepare(sql).all(...params)
}

export function insert(
    db: DatabaseSync,
    table: string,
    row: Record<string, SqlValue>,
): void {
    const statement = upsertStatement(table, row)
    db.prepare(statement.sql).run(...toInput(statement.params ?? []))
}

/** Executa as instruções em ordem; chame dentro de `transaction` para ser tudo ou nada. */
export function run(db: DatabaseSync, statements: SqlStatement[]): void {
    for (const statement of statements) {
        db.prepare(statement.sql).run(...toInput(statement.params ?? []))
    }
}

/** Grava só as colunas que mudaram, para não desfazer escritas do app. */
export function updateChanged(
    db: DatabaseSync,
    table: string,
    before: Record<string, SqlValue>,
    after: Record<string, SqlValue>,
): void {
    const columns = Object.keys(after).filter(
        (column) => after[column] !== before[column],
    )
    if (columns.length === 0) return

    db.prepare(
        `UPDATE ${table} SET ${columns.map((column) => `${column} = ?`).join(", ")} WHERE id = ?`,
    ).run(
        ...toInput(columns.map((column) => after[column])),
        before.id as string,
    )
}

function toInput(values: SqlValue[]): SQLInputValue[] {
    return values.map((value) =>
        typeof value === "boolean" ? Number(value) : value,
    )
}

/** BEGIN IMMEDIATE: ler e gravar sem que o app escreva no meio. */
export function transaction<T>(db: DatabaseSync, run: () => T): T {
    db.exec("BEGIN IMMEDIATE")
    try {
        const result = run()
        db.exec("COMMIT")
        return result
    } catch (error) {
        db.exec("ROLLBACK")
        throw error
    }
}
