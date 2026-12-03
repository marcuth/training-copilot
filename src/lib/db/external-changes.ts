import { reloadDatabase } from "./database-client"
import { dbDataVersion } from "./sqlite"

const POLL_INTERVAL_MS = 1000

type Listener = () => void

const listeners = new Set<Listener>()
let known: number | null = null
let timer: number | null = null
let checking = false

async function check(): Promise<void> {
    if (checking) return
    checking = true
    try {
        const version = await dbDataVersion()
        if (known !== null && version !== known) {
            await reloadDatabase()
            listeners.forEach((listener) => listener())
        }
        // só avança depois de recarregar, para tentar de novo se falhar
        known = version
    } catch (error) {
        console.error("Falha ao recarregar o banco de dados", error)
    } finally {
        checking = false
    }
}

/** Avisa quando o banco muda por fora do app (ex.: pelo servidor MCP). */
export function onExternalChange(listener: Listener): () => void {
    listeners.add(listener)
    if (timer === null) {
        void check()
        timer = window.setInterval(() => void check(), POLL_INTERVAL_MS)
    }

    return () => {
        listeners.delete(listener)
        if (listeners.size === 0 && timer !== null) {
            window.clearInterval(timer)
            timer = null
        }
    }
}
