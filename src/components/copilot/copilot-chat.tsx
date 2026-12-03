import {
    MessageScroller,
    MessageScrollerButton,
    MessageScrollerContent,
    MessageScrollerItem,
    MessageScrollerProvider,
    MessageScrollerViewport,
} from "@/components/ui/message-scroller"
import {
    LuBot,
    LuSparkles,
    LuSend,
    LuPlus,
    LuLoader,
    LuHistory,
    LuMaximize2,
    LuMinimize2,
    LuGlobe,
} from "react-icons/lu"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
    InputGroup,
    InputGroupAddon,
    InputGroupButton,
    InputGroupTextarea,
} from "@/components/ui/input-group"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { useAiSettings } from "@/contexts/ai-settings-context"
import { useWorkouts } from "@/contexts/workouts-context"
import { useCopilotChat } from "@/hooks/use-copilot-chat"
import { getFirecrawlConfig } from "@/lib/ai/firecrawl"
import { Button } from "@/components/ui/button"
import { useNavigate } from "react-router-dom"
import { cn } from "@/lib/utils"
import { useState } from "react"

import { CopilotMessage } from "./copilot-message"

interface CopilotChatProps {
    open: boolean
    onOpenChange: (open: boolean) => void
}

const STREAMING_MESSAGE_ID = "__streaming__"

const QUICK_ACTIONS = [
    {
        label: "📊 Analisar meu progresso",
        prompt: "Analise meu histórico de treinos e me diga onde estou progredindo, onde estagnei e o que devo ajustar. Use os números registrados.",
    },
    {
        label: "🏋️ Sugerir próximo treino",
        prompt: "Com base nos meus últimos treinos, sugira o próximo treino com exercícios, séries, repetições e cargas para progredir com segurança.",
    },
    {
        label: "⚖️ Checar equilíbrio e volume",
        prompt: "Avalie o equilíbrio entre os grupos musculares e o volume semanal nos meus treinos recentes. O que está sendo negligenciado?",
    },
    {
        label: "🏆 Resumir meus recordes",
        prompt: "Liste meus melhores resultados por exercício (carga máxima e 1RM estimado) e diga quais estão mais próximos de bater um novo recorde.",
    },
]

export function CopilotChat({ open, onOpenChange }: CopilotChatProps) {
    const {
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
    } = useCopilotChat()
    const [input, setInput] = useState("")
    const [expanded, setExpanded] = useState(false)
    const { workouts } = useWorkouts()
    const navigate = useNavigate()
    const { settings, updateSettings } = useAiSettings()
    const webConfigured = getFirecrawlConfig(settings) !== null
    const webEnabled = webConfigured && settings.webSearchEnabled !== false

    const toggleWebSearch = (): void => {
        if (!webConfigured) {
            navigate("/settings?tab=firecrawl")
            return
        }
        updateSettings({ webSearchEnabled: !webEnabled })
    }

    const canSend = input.trim().length > 0 && !isStreaming

    const handleSend = async (): Promise<void> => {
        const text = input.trim()
        if (!text || isStreaming) return
        setInput("")
        await sendMessage(text)
    }

    const handleSubmit = (e: React.FormEvent<HTMLFormElement>): void => {
        e.preventDefault()
        void handleSend()
    }

    const handleKeyDown = (
        e: React.KeyboardEvent<HTMLTextAreaElement>,
    ): void => {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault()
            void handleSend()
        }
    }

    const Title = expanded ? DialogTitle : SheetTitle

    const panel = (
        <>
            {/* Header */}
            <div className="flex shrink-0 flex-col gap-1.5 border-b border-border/50 p-4 pr-12">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary">
                            <LuBot className="h-4 w-4 text-primary-foreground" />
                        </div>
                        <div>
                            <Title className="text-sm leading-tight font-semibold">
                                Training Copilot
                            </Title>
                            <p className="text-xs text-muted-foreground">
                                Contexto:{" "}
                                <span className="font-medium text-primary">
                                    {workouts.length === 1
                                        ? "1 treino registrado"
                                        : `${workouts.length} treinos registrados`}
                                </span>
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-1">
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7"
                                    aria-label="Conversas anteriores"
                                    disabled={isStreaming}
                                >
                                    <LuHistory className="h-4 w-4" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                                align="end"
                                className="max-h-72 w-64 overflow-y-auto"
                            >
                                {sessions.length === 0 ? (
                                    <p className="px-2 py-1.5 text-xs text-muted-foreground">
                                        Nenhuma conversa ainda.
                                    </p>
                                ) : (
                                    sessions.map((session) => (
                                        <DropdownMenuItem
                                            key={session.id}
                                            onSelect={() =>
                                                switchSession(session.id)
                                            }
                                            className={
                                                session.id === activeSessionId
                                                    ? "bg-accent"
                                                    : undefined
                                            }
                                        >
                                            <span className="truncate text-xs">
                                                {session.title}
                                            </span>
                                        </DropdownMenuItem>
                                    ))
                                )}
                            </DropdownMenuContent>
                        </DropdownMenu>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            aria-label="Nova conversa"
                            onClick={newSession}
                            disabled={isStreaming}
                        >
                            <LuPlus className="h-4 w-4" />
                        </Button>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            aria-label={
                                expanded ? "Recolher chat" : "Expandir chat"
                            }
                            title={expanded ? "Recolher chat" : "Expandir chat"}
                            onClick={() => setExpanded((value) => !value)}
                        >
                            {expanded ? (
                                <LuMinimize2 className="h-4 w-4" />
                            ) : (
                                <LuMaximize2 className="h-4 w-4" />
                            )}
                        </Button>
                    </div>
                </div>
            </div>

            {/* Messages */}
            <div className="min-h-0 flex-1">
                <MessageScrollerProvider autoScroll>
                    <MessageScroller>
                        <MessageScrollerViewport>
                            <MessageScrollerContent
                                className={cn(
                                    "gap-4 px-4 py-4",
                                    expanded && "mx-auto w-full max-w-3xl",
                                )}
                            >
                                {messages.length === 0 && !isStreaming && (
                                    <div className="flex flex-col items-center gap-4 py-8 text-center">
                                        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10">
                                            <LuSparkles className="h-6 w-6 text-primary" />
                                        </div>
                                        <div>
                                            <p className="text-sm font-semibold">
                                                Olá! Sou seu Training Copilot
                                            </p>
                                            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                                                Tenho acesso ao seu histórico de
                                                treinos. Me peça análises de
                                                progresso, sugestões de treino
                                                ou qualquer ajuda com sua
                                                evolução.
                                            </p>
                                        </div>
                                        <div
                                            className={cn(
                                                "grid w-full gap-2",
                                                expanded
                                                    ? "grid-cols-2"
                                                    : "grid-cols-1",
                                            )}
                                        >
                                            {QUICK_ACTIONS.map((action) => (
                                                <Button
                                                    key={action.label}
                                                    variant="outline"
                                                    size="sm"
                                                    className="h-auto justify-start py-2 text-left text-xs"
                                                    onClick={() =>
                                                        void sendMessage(
                                                            action.prompt,
                                                        )
                                                    }
                                                >
                                                    {action.label}
                                                </Button>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {messages.map((msg) => (
                                    <MessageScrollerItem
                                        key={msg.id}
                                        messageId={msg.id}
                                        scrollAnchor={msg.role === "user"}
                                    >
                                        <CopilotMessage message={msg} />
                                    </MessageScrollerItem>
                                ))}

                                {isStreaming && streamingContent && (
                                    <MessageScrollerItem
                                        messageId={STREAMING_MESSAGE_ID}
                                    >
                                        <CopilotMessage
                                            message={{
                                                id: STREAMING_MESSAGE_ID,
                                                role: "assistant",
                                                content: streamingContent,
                                                createdAt:
                                                    new Date().toISOString(),
                                                sessionId:
                                                    activeSessionId ?? "",
                                            }}
                                            isStreaming
                                        />
                                    </MessageScrollerItem>
                                )}

                                {isStreaming &&
                                    (activity || !streamingContent) && (
                                        <div className="flex items-center gap-2 text-muted-foreground">
                                            <LuLoader className="h-3.5 w-3.5 shrink-0 animate-spin" />
                                            <span className="min-w-0 truncate text-xs">
                                                {activity ?? "Pensando..."}
                                            </span>
                                        </div>
                                    )}

                                {error && (
                                    <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                                        {error}
                                    </div>
                                )}
                            </MessageScrollerContent>
                        </MessageScrollerViewport>
                        <MessageScrollerButton />
                    </MessageScroller>
                </MessageScrollerProvider>
            </div>

            {/* Input */}
            <form
                onSubmit={handleSubmit}
                className="shrink-0 border-t border-border/50 p-4"
            >
                <InputGroup className={cn(expanded && "mx-auto max-w-3xl")}>
                    <InputGroupTextarea
                        placeholder="Pergunte algo sobre seus treinos... (Enter para enviar)"
                        value={input}
                        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                            setInput(e.target.value)
                        }
                        onKeyDown={handleKeyDown}
                        rows={3}
                        className="resize-none text-sm"
                        disabled={isStreaming}
                    />
                    <InputGroupAddon align="block-end">
                        <InputGroupButton
                            type="button"
                            size="xs"
                            variant={webEnabled ? "secondary" : "ghost"}
                            onClick={toggleWebSearch}
                            aria-label={
                                webConfigured
                                    ? webEnabled
                                        ? "Desligar busca na web"
                                        : "Ligar busca na web"
                                    : "Configurar busca na web"
                            }
                            title={
                                webConfigured
                                    ? webEnabled
                                        ? "Desligar busca na web"
                                        : "Ligar busca na web"
                                    : "Configurar busca na web"
                            }
                        >
                            <LuGlobe />
                            Web {webEnabled ? "ligada" : "desligada"}
                        </InputGroupButton>
                        <InputGroupButton
                            type="submit"
                            size="icon-sm"
                            variant="default"
                            className="ml-auto rounded-full"
                            disabled={!canSend}
                            aria-label="Enviar"
                        >
                            {isStreaming ? (
                                <LuLoader className="animate-spin" />
                            ) : (
                                <LuSend />
                            )}
                        </InputGroupButton>
                    </InputGroupAddon>
                </InputGroup>
            </form>
        </>
    )

    return (
        <>
            <Sheet open={open && !expanded} onOpenChange={onOpenChange}>
                <SheetContent
                    side="right"
                    className="flex h-full max-h-screen w-[420px] flex-col gap-0 overflow-hidden p-0 sm:max-w-[480px]"
                >
                    {panel}
                </SheetContent>
            </Sheet>
            <Dialog open={open && expanded} onOpenChange={onOpenChange}>
                <DialogContent className="flex h-[88vh] w-[min(1100px,calc(100vw-2rem))] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none">
                    {panel}
                </DialogContent>
            </Dialog>
        </>
    )
}
