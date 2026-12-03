import { LuCheck, LuLoader, LuPlugZap } from "react-icons/lu"
import { openUrl } from "@tauri-apps/plugin-opener"
import { useState, type FormEvent } from "react"

import {
    DEFAULT_FIRECRAWL_BASE_URL,
    getFirecrawlConfig,
    normalizeFirecrawlBaseUrl,
    searchWeb,
} from "../../lib/ai/firecrawl"
import { useAiSettings } from "../../contexts/ai-settings-context"
import { Button } from "../ui/button"
import { Input } from "../ui/input"
import { Label } from "../ui/label"

type Status = {
    kind: "idle" | "testing" | "success" | "error"
    message?: string
}

export function FirecrawlSettings() {
    const { settings, updateSettings } = useAiSettings()
    const [apiKey, setApiKey] = useState(settings.firecrawlApiKey ?? "")
    const [baseUrl, setBaseUrl] = useState(settings.firecrawlBaseUrl ?? "")
    const [status, setStatus] = useState<Status>({ kind: "idle" })

    const handleSave = (event: FormEvent): void => {
        event.preventDefault()
        const url = baseUrl.trim()
        if (url && !/^https?:\/\//i.test(url)) {
            setStatus({
                kind: "error",
                message: "A URL base deve começar com http:// ou https://.",
            })
            return
        }
        updateSettings({
            firecrawlApiKey: apiKey.trim() || undefined,
            firecrawlBaseUrl: url ? normalizeFirecrawlBaseUrl(url) : undefined,
        })
        setStatus({ kind: "success", message: "Configuração salva." })
    }

    const handleTest = async (): Promise<void> => {
        const config = getFirecrawlConfig({
            firecrawlApiKey: apiKey,
            firecrawlBaseUrl: baseUrl,
        })
        if (!config) {
            setStatus({
                kind: "error",
                message:
                    "Informe uma chave de API ou a URL de uma instância própria.",
            })
            return
        }
        setStatus({ kind: "testing", message: "Testando conexão..." })
        try {
            const results = await searchWeb(config, "Training Copilot", 1)
            setStatus({
                kind: "success",
                message:
                    results.length > 0
                        ? "Conexão funcionando."
                        : "Firecrawl respondeu; a busca não retornou resultados.",
            })
        } catch (cause) {
            setStatus({
                kind: "error",
                message:
                    cause instanceof Error ? cause.message : "Falha no teste.",
            })
        }
    }

    return (
        <div className="space-y-6">
            <div>
                <h2 className="font-heading text-lg font-bold">Firecrawl</h2>
                <p className="text-sm text-muted-foreground">
                    Configure o Firecrawl para permitir que o Copilot pesquise e
                    leia páginas da web.
                </p>
            </div>
            <form
                onSubmit={handleSave}
                className="space-y-4 rounded-xl border border-border/50 bg-card p-6"
            >
                <div className="space-y-1.5">
                    <Label htmlFor="firecrawl-key">Chave de API</Label>
                    <Input
                        id="firecrawl-key"
                        type="password"
                        value={apiKey}
                        onChange={(event) => setApiKey(event.target.value)}
                        placeholder="fc-..."
                        autoComplete="off"
                    />
                    <p className="text-xs text-muted-foreground">
                        Fica salva neste computador e também entra nos arquivos
                        de backup. Para uma instância própria sem autenticação,
                        deixe em branco.
                    </p>
                </div>
                <div className="space-y-1.5">
                    <Label htmlFor="firecrawl-url">URL base</Label>
                    <Input
                        id="firecrawl-url"
                        value={baseUrl}
                        onChange={(event) => setBaseUrl(event.target.value)}
                        placeholder={DEFAULT_FIRECRAWL_BASE_URL}
                        spellCheck={false}
                    />
                    <p className="text-xs text-muted-foreground">
                        Em branco usa o serviço em nuvem. Altere para uma
                        instância própria com API v2.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button type="submit">
                        <LuCheck className="mr-1.5 h-4 w-4" /> Salvar
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        disabled={status.kind === "testing"}
                        onClick={() => void handleTest()}
                    >
                        {status.kind === "testing" ? (
                            <LuLoader className="mr-1.5 h-4 w-4 animate-spin" />
                        ) : (
                            <LuPlugZap className="mr-1.5 h-4 w-4" />
                        )}
                        Testar conexão
                    </Button>
                    <Button
                        type="button"
                        variant="link"
                        onClick={() =>
                            void openUrl("https://www.firecrawl.dev")
                        }
                    >
                        Criar conta no Firecrawl
                    </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                    O teste faz uma busca real e pode consumir créditos.
                </p>
                {status.message &&
                    status.kind !== "idle" &&
                    status.kind !== "testing" && (
                        <p
                            role="status"
                            className={`text-sm ${status.kind === "error" ? "text-destructive" : "text-confirm"}`}
                        >
                            {status.message}
                        </p>
                    )}
            </form>
            <p className="text-xs text-muted-foreground">
                Quando a busca estiver ligada no Copilot, os termos de busca e
                as URLs serão enviados ao Firecrawl. Conteúdo de páginas web é
                tratado como referência externa.
            </p>
        </div>
    )
}
