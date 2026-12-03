import { createContext, useContext, useState, type ReactNode } from "react"

import { CopilotChat } from "../components/copilot/copilot-chat"

interface CopilotContextValue {
    open: boolean
    setOpen: (open: boolean) => void
}

const CopilotContext = createContext<CopilotContextValue | null>(null)

/** Mantém o painel do chat em um só lugar; qualquer página o abre pelo contexto. */
export function CopilotProvider({ children }: { children: ReactNode }) {
    const [open, setOpen] = useState(false)

    return (
        <CopilotContext.Provider value={{ open, setOpen }}>
            {children}
            <CopilotChat open={open} onOpenChange={setOpen} />
        </CopilotContext.Provider>
    )
}

export function useCopilot(): CopilotContextValue {
    const ctx = useContext(CopilotContext)
    if (!ctx) throw new Error("useCopilot must be used within CopilotProvider")
    return ctx
}
