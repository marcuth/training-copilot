import { LuTrash2 } from "react-icons/lu"

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "../ui/dialog"
import { formatDate } from "../../lib/workouts"
import type { Workout } from "../../types"
import { Button } from "../ui/button"

interface DeleteWorkoutDialogProps {
    workout: Workout | null
    onCancel: () => void
    onConfirm: (workout: Workout) => void
}

export function DeleteWorkoutDialog({
    workout,
    onCancel,
    onConfirm,
}: DeleteWorkoutDialogProps) {
    return (
        <Dialog
            open={workout !== null}
            onOpenChange={(open) => !open && onCancel()}
        >
            <DialogContent className="sm:max-w-[420px]">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <LuTrash2 className="h-5 w-5 text-destructive" />
                        Excluir treino
                    </DialogTitle>
                    <DialogDescription>
                        {workout
                            ? `O treino "${workout.name}" de ${formatDate(workout.performedAt)} e todas as suas séries serão excluídos. Não dá para desfazer.`
                            : null}
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <Button variant="outline" onClick={onCancel}>
                        Cancelar
                    </Button>
                    <Button
                        variant="destructive"
                        onClick={() => workout && onConfirm(workout)}
                    >
                        Excluir
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
