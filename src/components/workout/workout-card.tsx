import {
    LuCalendar,
    LuClock,
    LuPencil,
    LuTrash2,
    LuWeight,
} from "react-icons/lu"

import {
    describeSet,
    formatDate,
    formatKg,
    workoutSetCount,
    workoutVolume,
} from "../../lib/workouts"
import { useCatalog } from "../../contexts/catalog-context"
import type { Workout } from "../../types"
import { Button } from "../ui/button"
import { Badge } from "../ui/badge"

interface WorkoutCardProps {
    workout: Workout
    onEdit?: () => void
    onDelete?: () => void
}

export function WorkoutCard({ workout, onEdit, onDelete }: WorkoutCardProps) {
    const { catalog } = useCatalog()
    const groupOf = (catalogId?: string): string | undefined =>
        catalog.find((item) => item.id === catalogId)?.muscleGroup

    return (
        <div className="space-y-4 rounded-xl border border-border/50 bg-card p-6">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <h3 className="truncate text-base font-semibold">
                        {workout.name}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                            <LuCalendar className="h-3.5 w-3.5" />
                            {formatDate(workout.performedAt)}
                        </span>
                        {workout.durationMinutes ? (
                            <span className="flex items-center gap-1">
                                <LuClock className="h-3.5 w-3.5" />
                                {workout.durationMinutes} min
                            </span>
                        ) : null}
                        <span className="flex items-center gap-1">
                            <LuWeight className="h-3.5 w-3.5" />
                            {formatKg(Math.round(workoutVolume(workout)))} kg de
                            volume
                        </span>
                    </div>
                </div>
                {(onEdit || onDelete) && (
                    <div className="flex shrink-0 items-center gap-1">
                        {onEdit && (
                            <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                onClick={onEdit}
                                aria-label="Editar treino"
                            >
                                <LuPencil className="h-3.5 w-3.5" />
                            </Button>
                        )}
                        {onDelete && (
                            <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-destructive"
                                onClick={onDelete}
                                aria-label="Excluir treino"
                            >
                                <LuTrash2 className="h-3.5 w-3.5" />
                            </Button>
                        )}
                    </div>
                )}
            </div>

            <div className="space-y-3">
                {workout.exercises.map((exercise) => (
                    <div key={exercise.id}>
                        <p className="flex items-center gap-2 text-sm font-medium">
                            {exercise.name}
                            {groupOf(exercise.catalogId) && (
                                <Badge
                                    variant="outline"
                                    className="h-4 text-[10px] font-normal"
                                >
                                    {groupOf(exercise.catalogId)}
                                </Badge>
                            )}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {exercise.sets.map((set, index) => (
                                <Badge
                                    key={set.id}
                                    variant="secondary"
                                    className="font-normal tabular-nums"
                                >
                                    {index + 1}. {describeSet(set)}
                                </Badge>
                            ))}
                        </div>
                        {exercise.notes && (
                            <p className="mt-1 text-xs text-muted-foreground">
                                {exercise.notes}
                            </p>
                        )}
                    </div>
                ))}
            </div>

            {workout.notes && (
                <p className="border-t border-border/50 pt-3 text-xs text-muted-foreground">
                    {workout.notes}
                </p>
            )}

            <p className="text-[11px] text-muted-foreground">
                {workout.exercises.length} exercício(s) ·{" "}
                {workoutSetCount(workout)} série(s)
            </p>
        </div>
    )
}
