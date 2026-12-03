import { serveStdio } from "@modelcontextprotocol/server/stdio"
import type { DatabaseSync } from "node:sqlite"

import { defaultDatabasePath, openDatabase } from "./database"
import { version } from "../../package.json"
import { createServer } from "./server"

function main(): void {
    if (process.argv.includes("--version")) {
        console.log(version)
        return
    }

    // stdout é o canal do protocolo: mensagens vão para o stderr.
    let db: DatabaseSync
    try {
        db = openDatabase(defaultDatabasePath())
    } catch (error) {
        console.error(
            `training-copilot-mcp: ${error instanceof Error ? error.message : String(error)}`,
        )
        process.exitCode = 1
        return
    }

    serveStdio(() => createServer(db, version))
}

main()
