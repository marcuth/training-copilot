import { useCopilot } from "@/contexts/copilot-context"
import { Button } from "@/components/ui/button"
import type { ReactNode } from "react"
import { LuBot } from "react-icons/lu"

interface PageHeaderProps {
    title: string
    description: string
    /** Botões da página, exibidos antes do botão do Copilot */
    children?: ReactNode
}

export function PageHeader({ title, description, children }: PageHeaderProps) {
    const { setOpen } = useCopilot()

    return (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 px-8 py-5">
            <div className="min-w-0 flex-1 basis-72">
                <h1 className="font-heading text-2xl font-bold">{title}</h1>
                <p className="mt-0.5 text-sm text-muted-foreground">
                    {description}
                </p>
            </div>
            <div className="flex items-center gap-2">
                {children}
                <Button size="sm" onClick={() => setOpen(true)}>
                    <LuBot className="mr-1.5 h-3.5 w-3.5" />
                    Copilot
                </Button>
            </div>
        </div>
    )
}
