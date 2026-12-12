import { useState, useCallback } from "react"

import {
    addMessage,
    createChatSession,
    getChatSessions,
    getMessages,
    getDefaultProvider,
    getSettings,
    getCatalog,
    getBodyWeightEntries,
    getFoodEntries,
    getWorkouts,
    saveBodyWeightEntry,
    createFoodEntry,
    renameChatSession,
} from "../lib/db/database-client"
import { WELLNESS_TOOLS, prepareWellnessTool } from "../lib/ai/wellness-tools"
import { WORKOUT_TOOLS, prepareWorkoutTool } from "../lib/ai/workout-tools"
import { buildCopilotSystemPrompt } from "../lib/ai/prompt-builder"
import { prepareWebTool, WEB_TOOLS } from "../lib/ai/web-tools"
import { useWorkouts } from "../contexts/workouts-context"
import { createAiClient } from "../lib/ai/client-factory"
import { getFirecrawlConfig } from "../lib/ai/firecrawl"
import type { ChatMessage, ChatSession } from "../types"
import { streamReply } from "../lib/ai/chat-stream"

const MAX_TITLE_LENGTH = 40

function loadSessions(): ChatSession[] {
    return getChatSessions().sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
    )
}

function buildTitle(content: string): string {
    const text = content.replace(/\s+/g, " ").trim()
    return text.length > MAX_TITLE_LENGTH
        ? `${text.slice(0, MAX_TITLE_LENGTH)}…`
        : text
}

export function useCopilotChat() {
    const { addWorkout } = useWorkouts()
    const [sessions, setSessions] = useState<ChatSession[]>(() =>
        loadSessions(),
    )
    const [activeSessionId, setActiveSessionId] = useState<string | null>(
        () => loadSessions()[0]?.id ?? null,
    )
    const [messages, setMessages] = useState<ChatMessage[]>(() =>
        activeSessionId ? getMessages(activeSessionId) : [],
    )
    const [isStreaming, setIsStreaming] = useState(false)
    const [streamingContent, setStreamingContent] = useState("")
    const [error, setError] = useState<string | null>(null)
    const [activity, setActivity] = useState<string | null>(null)

    const switchSession = useCallback((sessionId: string) => {
        setActiveSessionId(sessionId)
        setMessages(getMessages(sessionId))
        setError(null)
    }, [])

    const newSession = useCallback(() => {
        const session = createChatSession()
        setSessions(loadSessions())
        setActiveSessionId(session.id)
        setMessages([])
        setError(null)
        return session
    }, [])

    const sendMessage = useCallback(
        async (content: string) => {
            setError(null)

            const provider = getDefaultProvider()
            if (!provider) {
                setError(
                    "Nenhum provedor de IA configurado. Vá em Configurações > Provedores de IA.",
                )
                return
            }

            let sessionId = activeSessionId
            if (!sessionId) {
                const session = createChatSession()
                sessionId = session.id
                setActiveSessionId(session.id)
            }

            const settings = getSettings()
            const model = settings.activeModelId ?? provider.defaultModel
            const webConfig = getFirecrawlConfig(settings)
            const webEnabled =
                webConfig !== null && settings.webSearchEnabled !== false

            const isFirstMessage = getMessages(sessionId).length === 0
            const userMsg = addMessage({ role: "user", content, sessionId })
            setMessages((prev) => [...prev, userMsg])
            if (isFirstMessage) {
                renameChatSession(sessionId, buildTitle(content))
            }
            setSessions(loadSessions())

            setIsStreaming(true)
            setStreamingContent("")

            let fullContent = ""
            // O contexto é lido a cada mensagem: treinos registrados (inclusive
            // pelo MCP) depois da última pergunta já entram na próxima.
            const workouts = getWorkouts()
            const bodyWeights = getBodyWeightEntries()
            const foodEntries = getFoodEntries()

            const saveAssistantMessage = (): void => {
                // Never persist empty replies: some providers reject them
                // when the history is sent back.
                if (!fullContent.trim() || !sessionId) return
                const assistantMsg = addMessage({
                    role: "assistant",
                    content: fullContent,
                    sessionId,
                    modelUsed: model,
                    contextUsed: JSON.stringify({
                        workoutCount: workouts.length,
                        bodyWeightCount: bodyWeights.length,
                        foodEntryCount: foodEntries.length,
                    }),
                })
                setMessages((prev) => [...prev, assistantMsg])
            }

            try {
                const client = createAiClient(provider)
                const history = getMessages(sessionId).filter(
                    (m) => m.role !== "system" && m.content.trim(),
                )

                await streamReply({
                    client,
                    model,
                    messages: [
                        {
                            role: "system",
                            content: buildCopilotSystemPrompt(
                                workouts,
                                getCatalog(),
                                {
                                    webSearch: webEnabled,
                                    bodyWeights,
                                    foodEntries,
                                },
                            ),
                        },
                        ...history.map((m) => ({
                            role: m.role as "user" | "assistant",
                            content: m.content,
                        })),
                    ],
                    tools: webEnabled
                        ? [...WORKOUT_TOOLS, ...WELLNESS_TOOLS, ...WEB_TOOLS]
                        : [...WORKOUT_TOOLS, ...WELLNESS_TOOLS],
                    prepareTool: (name, args) => {
                        if (
                            webConfig &&
                            (name === "web_search" || name === "read_web_page")
                        ) {
                            return prepareWebTool(webConfig, name, args)
                        }
                        if (
                            name === "log_body_weight" ||
                            name === "log_food_entry"
                        ) {
                            return prepareWellnessTool(
                                {
                                    saveWeight: saveBodyWeightEntry,
                                    logFood: createFoodEntry,
                                },
                                name,
                                args,
                            )
                        }
                        return prepareWorkoutTool(addWorkout, name, args)
                    },
                    onActivity: setActivity,
                    onContent: (text) => {
                        fullContent = text
                        setStreamingContent(text)
                    },
                })

                if (!fullContent.trim()) {
                    setError("O modelo retornou uma resposta vazia.")
                }
            } catch (err) {
                const message =
                    err instanceof Error ? err.message : "Erro desconhecido"
                // modelos sem tool calling rejeitam o pedido inteiro
                const hint = /tool|function/i.test(message)
                    ? " Se o modelo não aceita ferramentas, ele não consegue registrar treinos pelo chat: use o botão Colar texto na tela Registrar treino."
                    : ""
                setError(
                    (fullContent
                        ? `A resposta foi interrompida: ${message}`
                        : message) + hint,
                )
            } finally {
                // Keep whatever was received, even when the stream failed midway.
                saveAssistantMessage()
                setSessions(loadSessions())
                setIsStreaming(false)
                setStreamingContent("")
                setActivity(null)
            }
        },
        [activeSessionId, addWorkout],
    )

    return {
        sessions,
        activeSessionId,
        messages,
        isStreaming,
        streamingContent,
        error,
        activity,
        sendMessage,
        switchSession,
        newSession,
    }
}
