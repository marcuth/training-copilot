import { LuDownload, LuTriangleAlert, LuUpload } from "react-icons/lu"
import { useState } from "react"

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "../ui/dialog"
import {
    BackupError,
    parseBackup,
    type ParsedBackup,
} from "../../schemas/backup"
import { chooseBackupFile, saveBackupToFile } from "../../lib/db/backup-file"
import { restoreBackup } from "../../lib/db/database-client"
import { Button } from "../ui/button"

function formatDate(value: string): string {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString("pt-BR")
}

export function BackupSettings() {
    const [pending, setPending] = useState<ParsedBackup | null>(null)
    const [fileName, setFileName] = useState("")
    const [error, setError] = useState<string | null>(null)
    const [savedPath, setSavedPath] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)
    const [restoring, setRestoring] = useState(false)

    const handleSave = async (): Promise<void> => {
        setSaving(true)
        setError(null)
        setSavedPath(null)
        try {
            setSavedPath(await saveBackupToFile())
        } catch (cause) {
            setError(
                cause instanceof Error
                    ? cause.message
                    : "Falha ao salvar o backup.",
            )
        } finally {
            setSaving(false)
        }
    }

    const handleChoose = async (): Promise<void> => {
        setError(null)
        try {
            const file = await chooseBackupFile()
            if (!file) return
            setPending(parseBackup(file.contents))
            setFileName(file.path.split(/[\\/]/).pop() ?? file.path)
        } catch (cause) {
            setError(
                cause instanceof BackupError
                    ? cause.message
                    : cause instanceof Error
                      ? cause.message
                      : "Não foi possível ler o arquivo.",
            )
        }
    }

    const handleRestore = async (): Promise<void> => {
        if (!pending) return
        setRestoring(true)
        setError(null)
        try {
            await restoreBackup(pending.data)
            window.location.reload()
        } catch (cause) {
            console.error("Falha ao restaurar backup", cause)
            setError(
                "Restauração falhou. O banco atual foi mantido sem alterações.",
            )
            setRestoring(false)
        }
    }

    const counts = pending?.counts

    return (
        <>
            <section className="space-y-4 rounded-xl border border-border/50 bg-card p-6">
                <div>
                    <h2 className="font-semibold">Exportar backup</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Salva treinos, catálogo, conversas, provedores,
                        configurações, planejamento, água, peso e alimentação em
                        um arquivo JSON.
                    </p>
                </div>
                <Button onClick={() => void handleSave()} disabled={saving}>
                    <LuDownload className="mr-2 h-4 w-4" />
                    {saving ? "Salvando..." : "Salvar backup como..."}
                </Button>
                {savedPath && (
                    <p className="break-all text-xs text-muted-foreground">
                        Backup salvo em{" "}
                        <span className="font-mono text-foreground">
                            {savedPath}
                        </span>
                    </p>
                )}
                <p className="text-xs text-muted-foreground">
                    O arquivo inclui chaves de API dos provedores e do
                    Firecrawl. Guarde-o em local seguro.
                </p>
            </section>

            <section className="space-y-4 rounded-xl border border-border/50 bg-card p-6">
                <div>
                    <h2 className="font-semibold">Restaurar backup</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Escolha um backup JSON para substituir os dados deste
                        computador.
                    </p>
                </div>
                <Button variant="outline" onClick={() => void handleChoose()}>
                    <LuUpload className="mr-2 h-4 w-4" />
                    Escolher arquivo de backup
                </Button>
                {error && !pending && (
                    <p role="alert" className="text-sm text-destructive">
                        {error}
                    </p>
                )}
            </section>

            <Dialog
                open={pending !== null}
                onOpenChange={(open) => {
                    if (!open && !restoring) {
                        setPending(null)
                        setError(null)
                    }
                }}
            >
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <LuTriangleAlert className="h-5 w-5 text-destructive" />
                            Restaurar backup?
                        </DialogTitle>
                        <DialogDescription>
                            Os dados atuais serão substituídos pelos de{" "}
                            <strong>{fileName}</strong>
                            {pending &&
                                `, exportado em ${formatDate(pending.exportedAt)}`}
                            . Essa ação não pode ser desfeita.
                        </DialogDescription>
                    </DialogHeader>
                    {counts && (
                        <ul className="grid grid-cols-2 gap-2 text-sm">
                            {[
                                ["Treinos", counts.workouts],
                                ["Exercícios", counts.exercises],
                                ["Séries", counts.sets],
                                ["Catálogo", counts.catalog],
                                ["Pesos", counts.bodyWeights],
                                [
                                    "Registros de alimentação",
                                    counts.foodEntries,
                                ],
                                ["Conversas", counts.sessions],
                                ["Mensagens", counts.messages],
                                ["Provedores de IA", counts.providers],
                            ].map(([label, count]) => (
                                <li
                                    key={label}
                                    className="flex justify-between rounded-lg bg-muted px-3 py-2"
                                >
                                    <span className="text-muted-foreground">
                                        {label}
                                    </span>
                                    <span className="font-semibold tabular-nums">
                                        {count}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                    {error && (
                        <p role="alert" className="text-sm text-destructive">
                            {error}
                        </p>
                    )}
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={restoring}
                            onClick={() => setPending(null)}
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            disabled={restoring}
                            onClick={() => void handleRestore()}
                        >
                            {restoring ? "Restaurando..." : "Substituir dados"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
