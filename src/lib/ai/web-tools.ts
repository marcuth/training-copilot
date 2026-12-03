import type { ChatCompletionTool } from "openai/resources/chat/completions"

import { readWebPage, searchWeb, type FirecrawlConfig } from "./firecrawl"
import type { AsyncPreparedTool } from "./workout-tools"

export const WEB_TOOLS: ChatCompletionTool[] = [
    {
        type: "function",
        function: {
            name: "web_search",
            description:
                "Busca informações atuais na web sobre exercícios, equipamentos, nutrição esportiva ou recuperação. Use quando o usuário pedir informação atual ou baseada em fontes externas.",
            parameters: {
                type: "object",
                properties: {
                    query: { type: "string", description: "Termos da busca" },
                },
                required: ["query"],
                additionalProperties: false,
            },
        },
    },
    {
        type: "function",
        function: {
            name: "read_web_page",
            description:
                "Lê o conteúdo de uma página em Markdown quando o usuário informar uma URL ou quando os resultados da busca precisarem de mais detalhes.",
            parameters: {
                type: "object",
                properties: {
                    url: {
                        type: "string",
                        description: "Endereço http ou https",
                    },
                },
                required: ["url"],
                additionalProperties: false,
            },
        },
    },
]

function parseArguments(raw: string): Record<string, unknown> {
    try {
        const value: unknown = JSON.parse(raw || "{}")
        return typeof value === "object" && value !== null
            ? (value as Record<string, unknown>)
            : {}
    } catch {
        return {}
    }
}

export function prepareWebTool(
    config: FirecrawlConfig,
    name: string,
    rawArguments: string,
): AsyncPreparedTool {
    const args = parseArguments(rawArguments)
    const query = typeof args.query === "string" ? args.query.trim() : ""
    const url = typeof args.url === "string" ? args.url.trim() : ""
    const guard = async (action: () => Promise<unknown>): Promise<string> => {
        try {
            return JSON.stringify(await action())
        } catch (cause) {
            return JSON.stringify({
                error: cause instanceof Error ? cause.message : String(cause),
            })
        }
    }

    if (name === "web_search" && query) {
        return {
            activity: `Buscando na web: ${query}`,
            run: () =>
                guard(async () => ({
                    results: await searchWeb(config, query),
                })),
        }
    }
    if (name === "read_web_page" && url) {
        return {
            activity: `Lendo a página: ${url}`,
            run: () => guard(() => readWebPage(config, url)),
        }
    }
    return {
        activity: "Consultando a web",
        run: async () =>
            JSON.stringify({
                error: `Chamada inválida da ferramenta ${name}.`,
            }),
    }
}
