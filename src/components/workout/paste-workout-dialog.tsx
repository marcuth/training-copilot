import { LuClipboardPaste, LuTriangleAlert } from "react-icons/lu"
import { useMemo, useState } from "react"

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "../ui/dialog"
import {
    parseWorkoutText,
    type ParsedWorkoutText,
} from "../../lib/workout-text"
import { describeSet } from "../../lib/workouts"
import { Textarea } from "../ui/textarea"
import { Button } from "../ui/button"

const PLACEHOLDER = `Peck deck: 3 séries de 12 X 40kg
Mesa flexora: 2 séries de 12 X 26kg, 1 série de 8 x 26kg (falha)
Desenvolvimento: 2 séries 40kg X 12
Tríceps (unilateral): 2 séries de 5kg X 10
Prancha: 2 séries de 1m`

interface PasteWorkoutDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onApply: (parsed: ParsedWorkoutText) => void
}

export function PasteWorkoutDialog({
    open,
    onOpenChange,
    onApply,
}: PasteWorkoutDialogProps) {
    const [text, setText] = useState("")
    const parsed = useMemo(
        () => (text.trim() ? parseWorkoutText(text) : null),
        [text],
    )

    const handleApply = (): void => {
        if (!parsed || parsed.exercises.length === 0) return
        onApply(parsed)
        setText("")
        onOpenChange(false)
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[600px]">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <LuClipboardPaste className="h-5 w-5 text-primary" />
                        Colar treino
                    </DialogTitle>
                    <DialogDescription>
                        Cole o treino em texto, uma linha por exercício. O
                        formulário é preenchido para você conferir antes de
                        salvar.
                    </DialogDescription>
                </DialogHeader>

                <div className="flex flex-col gap-4 py-2">
                    <Textarea
                        value={text}
                        onChange={(event) => setText(event.target.value)}
                        placeholder={PLACEHOLDER}
                        rows={8}
                        className="font-mono text-xs"
                        aria-label="Treino em texto"
                        autoFocus
                    />

                    {parsed && parsed.unparsed.length > 0 && (
                        <div className="space-y-1 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                            <p className="flex items-center gap-1.5 font-medium">
                                <LuTriangleAlert className="h-3.5 w-3.5" />
                                {parsed.unparsed.length} linha(s) não
                                entendida(s) — ficarão de fora:
                            </p>
                            {parsed.unparsed.map((item) => (
                                <p key={item.line}>
                                    Linha {item.line}: "{item.text}" (
                                    {item.reason})
                                </p>
                            ))}
                        </div>
                    )}

                    {parsed && parsed.exercises.length > 0 && (
                        <div className="space-y-2 rounded-lg border border-border/50 bg-card p-3">
                            <p className="text-xs font-medium text-muted-foreground">
                                Interpretação ({parsed.exercises.length}{" "}
                                exercício(s))
                            </p>
                            {parsed.exercises.map((exercise, index) => (
                                <div key={index} className="text-xs">
                                    <span className="font-medium">
                                        {exercise.name}
                                    </span>
                                    <span className="text-muted-foreground">
                                        {" — "}
                                        {exercise.sets
                                            .map((set) =>
                                                describeSet({ ...set, id: "" }),
                                            )
                                            .join(" · ")}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <DialogFooter>
                    <Button
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                    >
                        Cancelar
                    </Button>
                    <Button
                        onClick={handleApply}
                        disabled={!parsed || parsed.exercises.length === 0}
                    >
                        Preencher formulário
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
