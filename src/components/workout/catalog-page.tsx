import { LuLibrary, LuPencil, LuPlus, LuSearch, LuTrash2 } from "react-icons/lu"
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
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "../ui/select"
import { CatalogExerciseDialog } from "./catalog-exercise-dialog"
import { useWorkouts } from "../../contexts/workouts-context"
import { useCatalog } from "../../contexts/catalog-context"
import { MUSCLE_GROUPS } from "../../schemas/catalog"
import { normalizeName } from "../../lib/workouts"
import type { CatalogExercise } from "../../types"
import { PageHeader } from "../layout/page-header"
import { Button } from "../ui/button"
import { Badge } from "../ui/badge"
import { Input } from "../ui/input"

const ALL = "all"

export function CatalogPage() {
    const { catalog, removeExercise } = useCatalog()
    const { workouts } = useWorkouts()
    const [query, setQuery] = useState("")
    const [group, setGroup] = useState(ALL)
    const [editing, setEditing] = useState<CatalogExercise | null>(null)
    const [creating, setCreating] = useState(false)
    const [toDelete, setToDelete] = useState<CatalogExercise | null>(null)

    // em quantos treinos cada exercício aparece
    const usage = useMemo(() => {
        const counts = new Map<string, number>()
        for (const workout of workouts) {
            for (const id of new Set(
                workout.exercises.map((exercise) => exercise.catalogId),
            )) {
                if (id) counts.set(id, (counts.get(id) ?? 0) + 1)
            }
        }
        return counts
    }, [workouts])

    const term = normalizeName(query)
    const filtered = catalog.filter(
        (exercise) =>
            (group === ALL || exercise.muscleGroup === group) &&
            (!term ||
                normalizeName(exercise.name).includes(term) ||
                normalizeName(exercise.equipment ?? "").includes(term)),
    )
    const groups = [
        ...MUSCLE_GROUPS,
        ...new Set(
            filtered
                .map((exercise) => exercise.muscleGroup)
                .filter(
                    (item) =>
                        !(MUSCLE_GROUPS as readonly string[]).includes(item),
                ),
        ),
    ].filter((item) =>
        filtered.some((exercise) => exercise.muscleGroup === item),
    )

    return (
        <div className="flex h-full flex-col">
            <PageHeader
                title="Catálogo"
                description="Seus exercícios, por grupo muscular. Os treinos se ligam a eles pelo nome."
            >
                <Button size="sm" onClick={() => setCreating(true)}>
                    <LuPlus className="mr-1.5 h-3.5 w-3.5" />
                    Novo exercício
                </Button>
            </PageHeader>

            <div className="flex-1 overflow-y-auto px-8 py-6">
                <div className="mx-auto max-w-2xl space-y-4">
                    <div className="flex gap-2">
                        <div className="relative flex-1">
                            <LuSearch className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                value={query}
                                onChange={(event) =>
                                    setQuery(event.target.value)
                                }
                                placeholder="Buscar exercício ou equipamento..."
                                className="pl-9"
                                aria-label="Buscar no catálogo"
                            />
                        </div>
                        <Select value={group} onValueChange={setGroup}>
                            <SelectTrigger
                                className="w-44"
                                aria-label="Filtrar por grupo muscular"
                            >
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value={ALL}>
                                    Todos os grupos
                                </SelectItem>
                                {MUSCLE_GROUPS.map((item) => (
                                    <SelectItem key={item} value={item}>
                                        {item}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    {filtered.length === 0 ? (
                        <div className="flex flex-col items-center gap-3 py-16 text-center">
                            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10">
                                <LuLibrary className="h-6 w-6 text-primary" />
                            </div>
                            <p className="text-sm font-semibold">
                                {catalog.length === 0
                                    ? "O catálogo está vazio"
                                    : "Nenhum exercício encontrado"}
                            </p>
                        </div>
                    ) : (
                        groups.map((item) => (
                            <div
                                key={item}
                                className="space-y-2 rounded-xl border border-border/50 bg-card p-6"
                            >
                                <h2 className="font-heading text-lg font-bold">
                                    {item}
                                </h2>
                                <div className="divide-y divide-border/50">
                                    {filtered
                                        .filter(
                                            (exercise) =>
                                                exercise.muscleGroup === item,
                                        )
                                        .map((exercise) => (
                                            <div
                                                key={exercise.id}
                                                className="flex items-center justify-between gap-3 py-2"
                                            >
                                                <div className="min-w-0">
                                                    <p className="truncate text-sm font-medium">
                                                        {exercise.name}
                                                    </p>
                                                    {(exercise.equipment ||
                                                        exercise.notes) && (
                                                        <p className="truncate text-xs text-muted-foreground">
                                                            {[
                                                                exercise.equipment,
                                                                exercise.notes,
                                                            ]
                                                                .filter(Boolean)
                                                                .join(" · ")}
                                                        </p>
                                                    )}
                                                </div>
                                                <div className="flex shrink-0 items-center gap-1">
                                                    {usage.has(exercise.id) && (
                                                        <Badge
                                                            variant="secondary"
                                                            className="font-normal"
                                                        >
                                                            {usage.get(
                                                                exercise.id,
                                                            )}{" "}
                                                            treino(s)
                                                        </Badge>
                                                    )}
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-7 w-7"
                                                        onClick={() =>
                                                            setEditing(exercise)
                                                        }
                                                        aria-label={`Editar ${exercise.name}`}
                                                    >
                                                        <LuPencil className="h-3.5 w-3.5" />
                                                    </Button>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-7 w-7 text-destructive"
                                                        onClick={() =>
                                                            setToDelete(
                                                                exercise,
                                                            )
                                                        }
                                                        aria-label={`Excluir ${exercise.name}`}
                                                    >
                                                        <LuTrash2 className="h-3.5 w-3.5" />
                                                    </Button>
                                                </div>
                                            </div>
                                        ))}
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>

            <CatalogExerciseDialog
                open={creating || editing !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setCreating(false)
                        setEditing(null)
                    }
                }}
                exercise={editing}
            />

            <Dialog
                open={toDelete !== null}
                onOpenChange={(open) => !open && setToDelete(null)}
            >
                <DialogContent className="sm:max-w-[420px]">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <LuTrash2 className="h-5 w-5 text-destructive" />
                            Excluir do catálogo
                        </DialogTitle>
                        <DialogDescription>
                            {toDelete
                                ? `"${toDelete.name}" sai do catálogo. Os treinos já registrados continuam com o exercício, só sem o vínculo.`
                                : null}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => setToDelete(null)}
                        >
                            Cancelar
                        </Button>
                        <Button
                            variant="destructive"
                            onClick={() => {
                                if (toDelete) removeExercise(toDelete.id)
                                setToDelete(null)
                            }}
                        >
                            Excluir
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
