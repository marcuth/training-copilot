import { open, save } from "@tauri-apps/plugin-dialog"
import { invoke } from "@tauri-apps/api/core"

import { exportBackup, flushDatabase } from "./database-client"

function defaultBackupName(): string {
    return `training-copilot-backup-${new Date().toISOString().slice(0, 10)}.json`
}

export async function saveBackupToFile(): Promise<string | null> {
    const path = await save({
        title: "Salvar backup do Training Copilot",
        defaultPath: defaultBackupName(),
        filters: [{ name: "Backup do Training Copilot", extensions: ["json"] }],
    })
    if (!path) return null

    const filePath = /\.json$/i.test(path) ? path : `${path}.json`
    await flushDatabase()
    await invoke("save_text_file", {
        path: filePath,
        contents: JSON.stringify(exportBackup(), null, 2),
    })
    return filePath
}

export async function chooseBackupFile(): Promise<{
    path: string
    contents: string
} | null> {
    const path = await open({
        title: "Escolher backup do Training Copilot",
        multiple: false,
        filters: [{ name: "Backup do Training Copilot", extensions: ["json"] }],
    })
    if (typeof path !== "string") return null
    const contents = await invoke<string>("read_text_file", { path })
    return { path, contents }
}
