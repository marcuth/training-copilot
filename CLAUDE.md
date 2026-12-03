# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Training Copilot is a local-first desktop app (Tauri v2 + React 19 + TypeScript + Vite 7 + Tailwind 4) to log workouts (exercises, sets, reps, loads), browse the history and chat with an LLM that knows it. It was modelled on Indie Copilot (same stack, architecture and UI design system). The UI is in Brazilian Portuguese; keep new user-facing strings in pt-BR.

## Commands

```bash
npm run tauri dev        # the real app (Vite on fixed port 1420 + Rust backend)
npm run tauri build      # production bundle (.exe/.msi/etc.)
npm run build            # tsc + vite build (frontend only)
npm run lint             # eslint .        (npm run lint:fix to autofix)
npm run format           # prettier --write .
npm run ci               # lint + prettier --check

npm run mcp:build         # MCP server → mcp/dist/training-copilot-mcp.mjs
npm run mcp:typecheck && npm run mcp:test

cd src-tauri && cargo test
cd src-tauri && cargo clippy -- -D warnings
cd src-tauri && cargo fmt
```

- `npm run dev` alone (plain browser) cannot work: the app needs Tauri's `invoke` to open the database and shows the "Não foi possível abrir o banco de dados" screen. Use `npm run tauri dev` for the real app.
- There is no frontend test framework; only `mcp/` has TypeScript tests (`node:test`) and Rust tests live next to the code (`src-tauri/src/db.rs`).

## Conventions

- **Formatting** (Prettier, see `.prettierrc`): 4 spaces, no semicolons, double quotes, trailing commas, imports sorted by line length descending (third-party first, then relative). Run `npm run format`, `npm run lint` and `npm run build` before committing.
- **TypeScript** is strict with `noUnusedLocals/Parameters`: no `any` (use `unknown`), explicit return types on functions, `interface` for object shapes, no `I` prefix. The target lib is ES2020 (no `Array.prototype.at`).
- **Naming**: files in kebab-case, components in PascalCase, constants and enum values in SCREAMING_SNAKE_CASE.
- **Validation**: forms and MCP inputs share the Zod v4 schema in `src/schemas/workout.ts`. Forms use react-hook-form + `zodResolver`.
- **Icons**: `react-icons/lu`. **Styling**: Tailwind 4 utilities, custom CSS only in `App.css`.
- **UI components** in `src/components/ui` were copied from Indie Copilot's design system and intentionally differ from `npx shadcn@latest add` output. Match the existing components rather than regenerating them.

## Architecture

### Data layer: SQLite behind a synchronous in-memory cache

- **Rust** (`src-tauri/src/db.rs`, `lib.rs`): a single `rusqlite` connection (bundled SQLite, WAL, `foreign_keys=ON`) in the app data dir (`training-copilot.db`). The schema is the `SCHEMA` constant plus `PRAGMA user_version`; there is no migration framework, so changing an existing table needs an explicit step in `db::init` (v1→v2 rebuilds `workout_sets`, see `migrates_a_v1_database_keeping_its_sets`). Commands: `db_select`, `db_execute`, `db_batch` (one transaction), `db_data_version`.
- **Tables**: `workouts` → `workout_exercises` → `workout_sets` (cascade deletes; a set has optional `reps`, `duration_seconds` for timed sets like plank, and `to_failure`/`unilateral` flags), plus `ai_providers`, `settings`, `chat_sessions`, `chat_messages`. `position` columns keep exercise/set order.
- **Frontend** (`src/lib/db/database-client.ts`, `sqlite.ts`): `initDatabase()` loads everything into memory before rendering (`src/main.tsx`). The API (`getWorkouts`, `createWorkout`, ...) stays synchronous; writes update the cache and go through an ordered promise queue. Getters return clones. Use upsert (`ON CONFLICT DO UPDATE`), never `INSERT OR REPLACE`.
- **Saving a workout** (`lib/db/workout-statements.ts`) upserts the workout, deletes its exercises (cascading to sets) and re-inserts them in one batch, so the submitted exercise list replaces the old one. Exercise/set ids are regenerated on every save.
- `lib/db/rows.ts` (row <-> object mapping, `assembleWorkouts`), `lib/workouts.ts` (stats, volume, 1RM via Epley, exercise history) and `lib/db/workout-statements.ts` must stay free of Tauri-only imports at runtime: the MCP server uses them.
- **External writes**: the MCP server writes to the same file while the app runs. `external-changes.ts` polls `PRAGMA data_version`, calls `reloadDatabase()` and notifies listeners (`WorkoutsProvider` subscribes). Without that, whole-row upserts from a stale cache would undo the MCP's writes.

### MCP server (`mcp/`)

A stdio server (official TypeScript SDK v2 + `node:sqlite`, Node 22.13+), bundled by `mcp/build.mjs` into a single `.mjs`. Tools: `list_workouts`, `get_workout`, `log_workout`, `log_workout_from_text`, `update_workout`, the four catalog tools, `delete_workout`, `list_exercises`, `get_exercise_history`, `get_stats`. It never creates or migrates the database: bump its `SCHEMA_VERSION` together with `db.rs` (a test enforces it). Never expose providers (API keys), chat or settings. Every tool needs `readOnly` or `writes` annotations; stdout carries the protocol, so log to stderr. Tests build the schema from the SQL in `db.rs`. Override the database path with `TRAINING_COPILOT_DB_PATH`.

### Exercise catalog

`exercise_catalog` (name, unique `name_key` without accents/case, `muscle_group` from `MUSCLE_GROUPS` in `src/schemas/catalog.ts`, equipment, notes). Workout exercises link to it through `workout_exercises.catalog_id` (`ON DELETE SET NULL`), resolved **by name** (`findCatalogExercise`, accent/case-insensitive) every time a workout is saved (`workoutFromInput(input, base, catalog)`); the exercise name stays copied in the workout, so deleting from the catalog never changes history. After any catalog create/rename/delete, `relinkChanges` + `relinkStatements` re-resolve every workout (app: `database-client.ts`; MCP: `relink()`). The initial catalog (`DEFAULT_CATALOG` in `lib/catalog.ts`) is inserted once by the app (`seedCatalog`, guarded by `settings.catalogSeeded`; deterministic `seed-*` ids). UI: `/catalog` (`CatalogPage`, `CatalogProvider`); MCP: `list_catalog`, `create_catalog_exercise`, `update_catalog_exercise`, `delete_catalog_exercise`. The Copilot prompt includes the catalog grouped by muscle.

### Logging from free text

`src/lib/workout-text.ts` is a deterministic parser (no LLM) for one-exercise-per-line text such as `Mesa flexora: 2 séries de 12 X 26kg, 1 série de 8 x 26kg (falha)`: series counts, reps, kg loads, durations (`1m`, `45s`, `1m30`), `(falha)`/`(unilateral)` markers (on a segment they apply to that set; on the exercise name, to all of its sets), unknown parentheses become exercise notes, plus optional `Treino:`/`Data:`/`Duração:`/`Obs:` header lines. Lines it cannot read are returned in `unparsed`, never dropped silently. It is used by the MCP tool `log_workout_from_text` (supports `dryRun`; writes nothing if any line is unparsed), by the chat tools in `lib/ai/workout-tools.ts` (`log_workout_from_text` and a structured `log_workout`, run through the tool loop in `chat-stream.ts`) and by the "Colar texto" dialog on the workout form. Tests: `mcp/test/workout-text.test.ts`, `workout-tools.test.ts` and the MCP test in `server.test.ts`.

### Copilot chat

`hooks/use-copilot-chat.ts` streams from the `openai` SDK with a configurable `baseURL` (`lib/ai/client-factory.ts`), so any OpenAI-compatible or local provider works. Provider/model configuration lives in Settings > Provedores de IA (same flow as Indie Copilot). The system prompt (`lib/ai/prompt-builder.ts`) is rebuilt on every message from the current workouts: general stats, per-exercise records and the 20 most recent workouts in compact text. The chat panel is a `Sheet` (expandable into a `Dialog`) owned by `CopilotProvider`; any page opens it via `useCopilot()` (`PageHeader` has the button). Replies render through `components/copilot/markdown-content.tsx`. The model can register workouts through OpenAI tool calling (see above); models without tool support get a hint to use "Colar texto" instead. There is no web search in this app.

## Gotchas

- The `tauri` crate and `@tauri-apps/api` must be on the same major.minor, or `tauri build` refuses to run. Bump them together, including plugin crates/packages.
- After changing npm dependencies while `tauri dev` is running, restart it (Vite answers `504 Outdated Optimize Dep` otherwise).
- `src-tauri/target/debug` grows fast; `cargo clean --profile dev` is safe when disk space gets tight.
- In `App.css`, `--input` is the border (and tint) of form fields. It must differ from `--card`, or fields disappear inside cards.
- Tauri's webview has no CSP configured (`csp: null`) and the app calls LLM providers directly from the browser context (`dangerouslyAllowBrowser`); keep that in mind before adding code that renders untrusted HTML.
