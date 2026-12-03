# Training Copilot

Aplicativo desktop (Tauri 2 + React 19) para registrar treinos, acompanhar o histórico e conversar com uma IA que conhece a sua evolução. Local-first: os dados ficam em um SQLite no seu computador, e a IA funciona com qualquer provedor compatível com a API da OpenAI (Ollama, LM Studio, OpenAI, DeepSeek, Groq, OpenRouter...).

## Recursos

- **Registro de treinos**: treino com data, duração e observações; exercícios com séries, repetições e cargas (kg). Criar, editar, excluir e buscar no histórico.
- **Catálogo de exercícios**: lista por grupo muscular (já vem com os mais comuns); ao registrar um treino, cada exercício é ligado ao do catálogo pelo nome (sem acento nem maiúsculas). Também no MCP (`list_catalog`, `create_catalog_exercise`, ...).
- **Visão geral**: treinos, frequência (7/30 dias), séries, volume total e melhores marcas (1RM estimado).
- **Copilot**: chat com o histórico como contexto. Configure o provedor em Configurações > Provedores de IA.
- **Colar treino em texto**: cole uma lista (`Mesa flexora: 2 séries de 12 x 26kg, 1 série de 8 x 26kg (falha)`) no botão _Colar texto_ do formulário, no chat do Copilot ou pelo MCP, e o treino é interpretado e registrado. Entende séries, repetições, carga em kg, duração (`1m`) e as marcas `(falha)` e `(unilateral)`.
- **Servidor MCP**: o Claude Code, o Claude Desktop, o Cursor etc. registram e consultam treinos.

## Como rodar

Requisitos: Node.js 22.13+ e [Rust](https://rustup.rs) (pré-requisitos do [Tauri](https://tauri.app/start/prerequisites/)).

```bash
npm install
npm run tauri dev      # o app de verdade (Vite na porta 1420 + backend Rust)
npm run tauri build    # instalador
```

`npm run dev` sobe apenas o frontend no navegador e **não** funciona sozinho: o app precisa do backend Tauri para abrir o banco.

## Servidor MCP

```bash
npm run mcp:build   # gera mcp/dist/training-copilot-mcp.mjs
claude mcp add --scope user training-copilot -- node "C:\caminho\para\mcp\dist\training-copilot-mcp.mjs"
```

Abra o app ao menos uma vez antes (ele cria o banco). Ferramentas: `list_workouts`, `get_workout`, `log_workout`, `log_workout_from_text`, `update_workout`, `delete_workout`, `list_exercises`, `get_exercise_history`, `get_stats`. O banco fica em `%APPDATA%\dev.marcuth.training-copilot\training-copilot.db` (ou defina `TRAINING_COPILOT_DB_PATH`).

## Desenvolvimento

```bash
npm run build                        # tsc + vite build
npm run lint && npm run format       # eslint e prettier
npm run mcp:typecheck && npm run mcp:test
cd src-tauri && cargo test
```

Veja o [CLAUDE.md](CLAUDE.md) para a arquitetura e as convenções.
