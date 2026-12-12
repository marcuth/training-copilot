use std::path::Path;
use std::sync::Mutex;

use rusqlite::types::{Value as SqlValue, ValueRef};
use rusqlite::{params_from_iter, Connection};
use serde::Deserialize;
use serde_json::{Map, Number, Value};

/// Conexão única do app com o SQLite, compartilhada pelos comandos Tauri.
pub struct Database(pub Mutex<Connection>);

#[derive(Debug, Deserialize)]
pub struct Statement {
    pub sql: String,
    #[serde(default)]
    pub params: Vec<Value>,
}

const SCHEMA_VERSION: i64 = 4;

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_providers (
    id            TEXT PRIMARY KEY NOT NULL,
    name          TEXT NOT NULL,
    base_url      TEXT NOT NULL,
    api_key       TEXT,
    default_model TEXT NOT NULL,
    is_default    INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workouts (
    id               TEXT PRIMARY KEY NOT NULL,
    name             TEXT NOT NULL,
    performed_at     TEXT NOT NULL,
    duration_minutes INTEGER,
    notes            TEXT,
    created_at       TEXT NOT NULL,
    updated_at       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_workouts_performed_at ON workouts(performed_at);

CREATE TABLE IF NOT EXISTS exercise_catalog (
    id           TEXT PRIMARY KEY NOT NULL,
    name         TEXT NOT NULL,
    name_key     TEXT NOT NULL UNIQUE,
    muscle_group TEXT NOT NULL,
    equipment    TEXT,
    notes        TEXT,
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workout_exercises (
    id         TEXT PRIMARY KEY NOT NULL,
    workout_id TEXT NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    notes      TEXT,
    position   INTEGER NOT NULL,
    catalog_id TEXT REFERENCES exercise_catalog(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_workout_exercises_workout ON workout_exercises(workout_id);

CREATE TABLE IF NOT EXISTS workout_sets (
    id          TEXT PRIMARY KEY NOT NULL,
    exercise_id TEXT NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE,
    reps             INTEGER,
    weight_kg        REAL NOT NULL DEFAULT 0,
    duration_seconds INTEGER,
    to_failure       INTEGER NOT NULL DEFAULT 0,
    unilateral       INTEGER NOT NULL DEFAULT 0,
    position         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_workout_sets_exercise ON workout_sets(exercise_id);

CREATE TABLE IF NOT EXISTS body_weight_entries (
    id         TEXT PRIMARY KEY NOT NULL,
    date       TEXT NOT NULL UNIQUE,
    weight_kg  REAL NOT NULL CHECK (weight_kg > 0),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_body_weight_date ON body_weight_entries(date);

CREATE TABLE IF NOT EXISTS food_entries (
    id          TEXT PRIMARY KEY NOT NULL,
    description TEXT NOT NULL CHECK (length(trim(description)) > 0),
    recorded_at TEXT NOT NULL,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_food_entries_recorded_at ON food_entries(recorded_at);

CREATE TABLE IF NOT EXISTS chat_sessions (
    id         TEXT PRIMARY KEY NOT NULL,
    title      TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_messages (
    id           TEXT PRIMARY KEY NOT NULL,
    session_id   TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    role         TEXT NOT NULL,
    content      TEXT NOT NULL,
    context_used TEXT,
    model_used   TEXT,
    created_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id);
";

pub fn open(path: &Path) -> Result<Connection, String> {
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    init(&conn)?;
    Ok(conn)
}

pub fn init(conn: &Connection) -> Result<(), String> {
    conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;")
        .map_err(|e| e.to_string())?;

    let version: i64 = conn
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(|e| e.to_string())?;

    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    // v1 -> v2: as séries passaram a aceitar duração (sem repetições) e as marcas
    // de falha/unilateral. Mudar o NOT NULL de `reps` exige recriar a tabela.
    let migrate_sets = version == 1;
    if migrate_sets {
        tx.execute_batch(
            "DROP INDEX IF EXISTS idx_workout_sets_exercise;
             ALTER TABLE workout_sets RENAME TO workout_sets_v1;",
        )
        .map_err(|e| e.to_string())?;
    }
    tx.execute_batch(SCHEMA).map_err(|e| e.to_string())?;
    if migrate_sets {
        tx.execute_batch(
            "INSERT INTO workout_sets (id, exercise_id, reps, weight_kg, position)
                 SELECT id, exercise_id, reps, weight_kg, position FROM workout_sets_v1;
             DROP TABLE workout_sets_v1;",
        )
        .map_err(|e| e.to_string())?;
    }
    // v2 -> v3: exercício do treino vinculado ao catálogo (o nome continua copiado
    // no treino, então apagar do catálogo não muda o histórico).
    let has_catalog_id: i64 = tx
        .query_row(
            "SELECT COUNT(*) FROM pragma_table_info('workout_exercises') WHERE name = 'catalog_id'",
            [],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;
    if has_catalog_id == 0 {
        tx.execute_batch(
            "ALTER TABLE workout_exercises ADD COLUMN catalog_id TEXT REFERENCES exercise_catalog(id) ON DELETE SET NULL;",
        )
        .map_err(|e| e.to_string())?;
    }
    tx.execute_batch(
        "CREATE INDEX IF NOT EXISTS idx_workout_exercises_catalog ON workout_exercises(catalog_id);",
    )
    .map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;

    conn.pragma_update(None, "user_version", SCHEMA_VERSION)
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn to_sql(value: &Value) -> SqlValue {
    match value {
        Value::Null => SqlValue::Null,
        Value::Bool(b) => SqlValue::Integer(i64::from(*b)),
        Value::Number(n) => match n.as_i64() {
            Some(i) => SqlValue::Integer(i),
            None => SqlValue::Real(n.as_f64().unwrap_or_default()),
        },
        Value::String(s) => SqlValue::Text(s.clone()),
        other => SqlValue::Text(other.to_string()),
    }
}

fn to_json(value: ValueRef<'_>) -> Value {
    match value {
        ValueRef::Null => Value::Null,
        ValueRef::Integer(i) => Value::Number(i.into()),
        ValueRef::Real(f) => Number::from_f64(f).map_or(Value::Null, Value::Number),
        ValueRef::Text(t) => Value::String(String::from_utf8_lossy(t).into_owned()),
        ValueRef::Blob(b) => Value::Array(b.iter().map(|byte| Value::from(*byte)).collect()),
    }
}

pub fn select(
    conn: &Connection,
    sql: &str,
    params: &[Value],
) -> Result<Vec<Map<String, Value>>, String> {
    let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
    let columns: Vec<String> = stmt.column_names().map(|c| c.to_string()).collect();

    let rows = stmt
        .query_map(params_from_iter(params.iter().map(to_sql)), |row| {
            let mut map = Map::new();
            for (index, name) in columns.iter().enumerate() {
                map.insert(name.clone(), to_json(row.get_ref(index)?));
            }
            Ok(map)
        })
        .map_err(|e| e.to_string())?;

    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

/// Contador do SQLite que só muda quando outra conexão grava no banco.
pub fn data_version(conn: &Connection) -> Result<i64, String> {
    conn.query_row("PRAGMA data_version", [], |row| row.get(0))
        .map_err(|e| e.to_string())
}

pub fn execute(conn: &Connection, sql: &str, params: &[Value]) -> Result<usize, String> {
    conn.execute(sql, params_from_iter(params.iter().map(to_sql)))
        .map_err(|e| e.to_string())
}

/// Executa todas as instruções em uma única transação: ou grava tudo, ou nada.
pub fn batch(conn: &mut Connection, statements: &[Statement]) -> Result<(), String> {
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    for statement in statements {
        tx.execute(
            &statement.sql,
            params_from_iter(statement.params.iter().map(to_sql)),
        )
        .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn memory() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        init(&conn).unwrap();
        conn
    }

    fn workout(id: &str) -> Statement {
        Statement {
            sql: "INSERT INTO workouts (id, name, performed_at, created_at, updated_at) VALUES (?1, ?2, ?3, ?3, ?3)"
                .into(),
            params: vec![json!(id), json!("Treino A"), json!("2026-01-01")],
        }
    }

    fn temp_db(label: &str) -> std::path::PathBuf {
        let path = std::env::temp_dir().join(format!(
            "training-copilot-{label}-{}.db",
            std::process::id()
        ));
        let _ = std::fs::remove_file(&path);
        path
    }

    fn remove_db(path: &Path) {
        for suffix in ["", "-wal", "-shm"] {
            let _ = std::fs::remove_file(format!("{}{}", path.display(), suffix));
        }
    }

    #[test]
    fn init_creates_schema_and_is_idempotent() {
        let conn = memory();
        init(&conn).unwrap();

        let tables = select(
            &conn,
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
            &[],
        )
        .unwrap();
        let names: Vec<&str> = tables.iter().map(|t| t["name"].as_str().unwrap()).collect();

        assert_eq!(
            names,
            vec![
                "ai_providers",
                "body_weight_entries",
                "chat_messages",
                "chat_sessions",
                "exercise_catalog",
                "food_entries",
                "settings",
                "workout_exercises",
                "workout_sets",
                "workouts"
            ]
        );
    }

    #[test]
    fn open_creates_a_database_file() {
        let path = temp_db("open");

        let conn = open(&path).unwrap();
        execute(
            &conn,
            "INSERT INTO settings (key, value) VALUES ('a', 'b')",
            &[],
        )
        .unwrap();
        drop(conn);

        let reopened = open(&path).unwrap();
        let rows = select(&reopened, "SELECT value FROM settings WHERE key = 'a'", &[]).unwrap();
        assert_eq!(rows[0]["value"], json!("b"));

        drop(reopened);
        remove_db(&path);
    }

    #[test]
    fn data_version_changes_only_with_external_writes() {
        let path = temp_db("version");
        let app = open(&path).unwrap();
        let other = open(&path).unwrap();
        let insert = "INSERT INTO settings (key, value) VALUES (?1, 'v')";
        let before = data_version(&app).unwrap();

        execute(&app, insert, &[json!("own")]).unwrap();
        assert_eq!(data_version(&app).unwrap(), before);

        execute(&other, insert, &[json!("external")]).unwrap();
        assert_ne!(data_version(&app).unwrap(), before);

        drop((app, other));
        remove_db(&path);
    }

    #[test]
    fn open_fails_for_an_invalid_path() {
        let path = std::env::temp_dir()
            .join("training-copilot-missing-dir")
            .join("x.db");
        assert!(open(&path).is_err());
    }

    #[test]
    fn values_round_trip_with_their_types() {
        let conn = memory();
        conn.execute_batch("CREATE TABLE t (n INTEGER, f REAL, s TEXT, b BLOB, z TEXT)")
            .unwrap();

        execute(
            &conn,
            "INSERT INTO t (n, f, s, b, z) VALUES (?1, ?2, ?3, ?4, ?5)",
            &[
                json!(true),
                json!(1.5),
                json!({"a": 1}),
                json!([1, 2]),
                Value::Null,
            ],
        )
        .unwrap();
        conn.execute("UPDATE t SET b = X'0102'", []).unwrap();

        let rows = select(&conn, "SELECT n, f, s, b, z FROM t", &[]).unwrap();
        assert_eq!(rows[0]["n"], json!(1));
        assert_eq!(rows[0]["f"], json!(1.5));
        assert_eq!(rows[0]["s"], json!("{\"a\":1}"));
        assert_eq!(rows[0]["b"], json!([1, 2]));
        assert_eq!(rows[0]["z"], Value::Null);
    }

    #[test]
    fn non_finite_reals_become_null_and_large_numbers_become_reals() {
        let conn = memory();
        let rows = select(&conn, "SELECT 1e999 AS inf", &[]).unwrap();
        assert_eq!(rows[0]["inf"], Value::Null);

        let big = json!(u64::MAX);
        let rows = select(&conn, "SELECT ?1 AS v", &[big]).unwrap();
        assert!(rows[0]["v"].is_number());
    }

    #[test]
    fn select_rejects_invalid_sql() {
        assert!(select(&memory(), "SELEKT 1", &[]).is_err());
    }

    #[test]
    fn execute_reports_affected_rows_and_errors() {
        let conn = memory();
        assert_eq!(
            execute(
                &conn,
                "INSERT INTO settings (key, value) VALUES (?1, ?2)",
                &[json!("k"), json!("v")]
            )
            .unwrap(),
            1
        );
        assert!(execute(&conn, "INSERT INTO missing VALUES (1)", &[]).is_err());
    }

    #[test]
    fn batch_commits_all_statements() {
        let mut conn = memory();
        batch(&mut conn, &[workout("a"), workout("b")]).unwrap();

        let rows = select(&conn, "SELECT id FROM workouts ORDER BY id", &[]).unwrap();
        assert_eq!(rows.len(), 2);
    }

    #[test]
    fn batch_rolls_back_everything_on_failure() {
        let mut conn = memory();
        let result = batch(&mut conn, &[workout("a"), workout("a")]);

        assert!(result.is_err());
        let rows = select(&conn, "SELECT id FROM workouts", &[]).unwrap();
        assert!(rows.is_empty());
    }

    #[test]
    fn deleting_a_workout_cascades_to_exercises_and_sets() {
        let mut conn = memory();
        batch(
            &mut conn,
            &[
                workout("w"),
                Statement {
                    sql: "INSERT INTO workout_exercises (id, workout_id, name, position) VALUES ('e', 'w', 'Supino', 0)".into(),
                    params: vec![],
                },
                Statement {
                    sql: "INSERT INTO workout_sets (id, exercise_id, reps, weight_kg, position) VALUES ('s', 'e', 8, 60, 0)".into(),
                    params: vec![],
                },
            ],
        )
        .unwrap();

        execute(&conn, "DELETE FROM workouts WHERE id = 'w'", &[]).unwrap();

        for table in ["workout_exercises", "workout_sets"] {
            let rows = select(&conn, &format!("SELECT id FROM {table}"), &[]).unwrap();
            assert!(rows.is_empty(), "{table} should be empty");
        }
    }

    #[test]
    fn deleting_a_chat_session_cascades_to_its_messages() {
        let mut conn = memory();
        batch(
            &mut conn,
            &[
                Statement {
                    sql: "INSERT INTO chat_sessions (id, title, created_at, updated_at) VALUES ('s', 't', 'x', 'x')".into(),
                    params: vec![],
                },
                Statement {
                    sql: "INSERT INTO chat_messages (id, session_id, role, content, created_at) VALUES ('m', 's', 'user', 'oi', 'x')".into(),
                    params: vec![],
                },
            ],
        )
        .unwrap();

        execute(&conn, "DELETE FROM chat_sessions WHERE id = 's'", &[]).unwrap();

        let rows = select(&conn, "SELECT id FROM chat_messages", &[]).unwrap();
        assert!(rows.is_empty());
    }

    #[test]
    fn foreign_keys_reject_orphans() {
        let conn = memory();
        let result = execute(
            &conn,
            "INSERT INTO workout_exercises (id, workout_id, name, position) VALUES ('e', 'nope', 'x', 0)",
            &[],
        );
        assert!(result.is_err());
    }

    #[test]
    fn statements_deserialize_with_optional_params() {
        let statement: Statement = serde_json::from_value(json!({"sql": "SELECT 1"})).unwrap();
        assert!(statement.params.is_empty());
    }

    #[test]
    fn migrates_a_v1_database_keeping_its_sets() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "PRAGMA foreign_keys = ON;
             CREATE TABLE workouts (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, performed_at TEXT NOT NULL, duration_minutes INTEGER, notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
             CREATE TABLE workout_exercises (id TEXT PRIMARY KEY NOT NULL, workout_id TEXT NOT NULL REFERENCES workouts(id) ON DELETE CASCADE, name TEXT NOT NULL, notes TEXT, position INTEGER NOT NULL);
             CREATE TABLE workout_sets (id TEXT PRIMARY KEY NOT NULL, exercise_id TEXT NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE, reps INTEGER NOT NULL, weight_kg REAL NOT NULL DEFAULT 0, position INTEGER NOT NULL);
             CREATE INDEX idx_workout_sets_exercise ON workout_sets(exercise_id);
             INSERT INTO workouts VALUES ('w', 'A', '2026-01-01', NULL, NULL, 'x', 'x');
             INSERT INTO workout_exercises VALUES ('e', 'w', 'Supino', NULL, 0);
             INSERT INTO workout_sets VALUES ('s', 'e', 8, 60, 0);
             PRAGMA user_version = 1;",
        )
        .unwrap();

        init(&conn).unwrap();

        let rows = select(
            &conn,
            "SELECT reps, weight_kg, duration_seconds, to_failure, unilateral FROM workout_sets",
            &[],
        )
        .unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0]["reps"], json!(8));
        assert_eq!(rows[0]["weight_kg"], json!(60.0));
        assert_eq!(rows[0]["duration_seconds"], Value::Null);
        assert_eq!(rows[0]["to_failure"], json!(0));

        // reps agora aceita NULL (séries por tempo)
        execute(
            &conn,
            "INSERT INTO workout_sets (id, exercise_id, duration_seconds, position) VALUES ('t', 'e', 60, 1)",
            &[],
        )
        .unwrap();
        let version = select(&conn, "PRAGMA user_version", &[]).unwrap();
        assert_eq!(version[0]["user_version"], json!(SCHEMA_VERSION));
    }

    #[test]
    fn migrates_a_v2_database_and_links_exercises_to_the_catalog() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "PRAGMA foreign_keys = ON;
             CREATE TABLE workouts (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, performed_at TEXT NOT NULL, duration_minutes INTEGER, notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
             CREATE TABLE workout_exercises (id TEXT PRIMARY KEY NOT NULL, workout_id TEXT NOT NULL REFERENCES workouts(id) ON DELETE CASCADE, name TEXT NOT NULL, notes TEXT, position INTEGER NOT NULL);
             INSERT INTO workouts VALUES ('w', 'A', '2026-01-01', NULL, NULL, 'x', 'x');
             INSERT INTO workout_exercises VALUES ('e', 'w', 'Supino', NULL, 0);
             PRAGMA user_version = 2;",
        )
        .unwrap();

        init(&conn).unwrap();

        let rows = select(&conn, "SELECT name, catalog_id FROM workout_exercises", &[]).unwrap();
        assert_eq!(rows[0]["name"], json!("Supino"));
        assert_eq!(rows[0]["catalog_id"], Value::Null);

        execute(
            &conn,
            "INSERT INTO exercise_catalog (id, name, name_key, muscle_group, created_at, updated_at) VALUES ('c', 'Supino', 'supino', 'Peito', 'x', 'x')",
            &[],
        )
        .unwrap();
        execute(&conn, "UPDATE workout_exercises SET catalog_id = 'c'", &[]).unwrap();

        // apagar do catálogo mantém o exercício no treino, só desvincula
        execute(&conn, "DELETE FROM exercise_catalog WHERE id = 'c'", &[]).unwrap();
        let rows = select(&conn, "SELECT catalog_id FROM workout_exercises", &[]).unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0]["catalog_id"], Value::Null);

        // o nome do catálogo é único (sem acento nem maiúsculas)
        let insert = "INSERT INTO exercise_catalog (id, name, name_key, muscle_group, created_at, updated_at) VALUES (?1, 'X', 'x', 'Peito', 'x', 'x')";
        execute(&conn, insert, &[json!("a")]).unwrap();
        assert!(execute(&conn, insert, &[json!("b")]).is_err());
    }

    #[test]
    fn timed_sets_have_no_reps() {
        let conn = memory();
        batch_insert_workout(&conn);
        execute(
            &conn,
            "INSERT INTO workout_sets (id, exercise_id, duration_seconds, unilateral, position) VALUES ('p', 'e', 60, 1, 0)",
            &[],
        )
        .unwrap();
        let rows = select(
            &conn,
            "SELECT reps, duration_seconds, unilateral FROM workout_sets",
            &[],
        )
        .unwrap();
        assert_eq!(rows[0]["reps"], Value::Null);
        assert_eq!(rows[0]["duration_seconds"], json!(60));
        assert_eq!(rows[0]["unilateral"], json!(1));
    }

    #[test]
    fn v3_upgrade_adds_daily_logs_without_losing_workouts() {
        let conn = memory();
        batch_insert_workout(&conn);
        execute(
            &conn,
            "INSERT INTO workout_sets (id, exercise_id, reps, weight_kg, position) VALUES ('s', 'e', 8, 40, 0)",
            &[],
        )
        .unwrap();
        execute(&conn, "DROP INDEX idx_body_weight_date", &[]).unwrap();
        execute(&conn, "DROP INDEX idx_food_entries_recorded_at", &[]).unwrap();
        execute(&conn, "DROP TABLE body_weight_entries", &[]).unwrap();
        execute(&conn, "DROP TABLE food_entries", &[]).unwrap();
        conn.pragma_update(None, "user_version", 3).unwrap();

        init(&conn).unwrap();

        let old = select(&conn, "SELECT id FROM workouts WHERE id = 'w'", &[]).unwrap();
        assert_eq!(old.len(), 1);
        execute(
            &conn,
            "INSERT INTO body_weight_entries (id, date, weight_kg, created_at, updated_at) VALUES ('b1', '2026-12-12', 72.4, 'x', 'x')",
            &[],
        )
        .unwrap();
        assert!(execute(
            &conn,
            "INSERT INTO body_weight_entries (id, date, weight_kg, created_at, updated_at) VALUES ('b2', '2026-12-12', 73, 'x', 'x')",
            &[],
        )
        .is_err());
        execute(
            &conn,
            "INSERT INTO food_entries (id, description, recorded_at, created_at, updated_at) VALUES ('f1', 'Almoço', '2026-12-12T12:00', 'x', 'x')",
            &[],
        )
        .unwrap();
        let version = select(&conn, "PRAGMA user_version", &[]).unwrap();
        assert_eq!(version[0]["user_version"], json!(SCHEMA_VERSION));
    }

    fn batch_insert_workout(conn: &Connection) {
        conn.execute_batch(
            "INSERT INTO workouts (id, name, performed_at, created_at, updated_at) VALUES ('w', 'A', '2026-01-01', 'x', 'x');
             INSERT INTO workout_exercises (id, workout_id, name, position) VALUES ('e', 'w', 'Prancha', 0);",
        )
        .unwrap();
    }
}
