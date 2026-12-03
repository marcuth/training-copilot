export const DEFAULT_FIRECRAWL_BASE_URL = "https://api.firecrawl.dev"

export interface FirecrawlConfig {
    baseUrl: string
    apiKey?: string
}

export interface FirecrawlResult {
    title: string
    url: string
    description: string
}

export function normalizeFirecrawlBaseUrl(value?: string): string {
    const url = (value ?? "").trim().replace(/\/+$/, "").replace(/\/v2$/, "")
    return url || DEFAULT_FIRECRAWL_BASE_URL
}

export function getFirecrawlConfig(settings: {
    firecrawlApiKey?: string
    firecrawlBaseUrl?: string
}): FirecrawlConfig | null {
    const baseUrl = normalizeFirecrawlBaseUrl(settings.firecrawlBaseUrl)
    const apiKey = settings.firecrawlApiKey?.trim() || undefined
    if (!apiKey && baseUrl === DEFAULT_FIRECRAWL_BASE_URL) return null
    return { baseUrl, apiKey }
}

function asRecord(value: unknown): Record<string, unknown> {
    return typeof value === "object" && value !== null
        ? (value as Record<string, unknown>)
        : {}
}

async function request(
    config: FirecrawlConfig,
    endpoint: "search" | "scrape",
    body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
    let response: Response
    try {
        response = await fetch(`${config.baseUrl}/v2/${endpoint}`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                ...(config.apiKey
                    ? { Authorization: `Bearer ${config.apiKey}` }
                    : {}),
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(60_000),
        })
    } catch {
        throw new Error(
            `Não foi possível acessar o Firecrawl em ${config.baseUrl}.`,
        )
    }

    const payload = asRecord(await response.json().catch(() => null))
    if (!response.ok || payload.success === false) {
        if (response.status === 401 || response.status === 403) {
            throw new Error("O Firecrawl recusou a chave de API.")
        }
        if (response.status === 402)
            throw new Error("Os créditos do Firecrawl acabaram.")
        if (response.status === 429) {
            throw new Error("Limite de requisições do Firecrawl atingido.")
        }
        const detail =
            typeof payload.error === "string" ? `: ${payload.error}` : "."
        throw new Error(
            `O Firecrawl respondeu com erro ${response.status}${detail}`,
        )
    }
    if (payload.success !== true) {
        throw new Error(
            "Resposta inesperada do Firecrawl. Confira se a URL usa a API v2.",
        )
    }
    return asRecord(payload.data)
}

export async function searchWeb(
    config: FirecrawlConfig,
    query: string,
    limit = 5,
): Promise<FirecrawlResult[]> {
    const data = await request(config, "search", {
        query: query.slice(0, 500),
        limit,
    })
    return (Array.isArray(data.web) ? data.web : []).map((item) => {
        const result = asRecord(item)
        return {
            title: typeof result.title === "string" ? result.title : "",
            url: typeof result.url === "string" ? result.url : "",
            description:
                typeof result.description === "string"
                    ? result.description
                    : "",
        }
    })
}

export async function readWebPage(
    config: FirecrawlConfig,
    url: string,
): Promise<{
    title: string
    url: string
    content: string
    truncated: boolean
}> {
    if (!/^https?:\/\//i.test(url)) {
        throw new Error("Só é possível ler endereços http ou https.")
    }
    const data = await request(config, "scrape", {
        url,
        formats: ["markdown"],
        onlyMainContent: true,
    })
    const content = typeof data.markdown === "string" ? data.markdown : ""
    const metadata = asRecord(data.metadata)
    return {
        title: typeof metadata.title === "string" ? metadata.title : "",
        url:
            typeof metadata.sourceURL === "string" && metadata.sourceURL
                ? metadata.sourceURL
                : url,
        content: content.slice(0, 15_000),
        truncated: content.length > 15_000,
    }
}
