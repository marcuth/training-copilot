import { LuDumbbell, LuPlus, LuSearch } from "react-icons/lu"
import { useNavigate } from "react-router-dom"
import { useState } from "react"

import { useWorkouts } from "../../contexts/workouts-context"
import { DeleteWorkoutDialog } from "./delete-workout-dialog"
import { normalizeName } from "../../lib/workouts"
import { PageHeader } from "../layout/page-header"
import { WorkoutCard } from "./workout-card"
import type { Workout } from "../../types"
import { Button } from "../ui/button"
import { Input } from "../ui/input"

export function HistoryPage() {
    const { workouts, removeWorkout } = useWorkouts()
    const navigate = useNavigate()
    const [query, setQuery] = useState("")
    const [toDelete, setToDelete] = useState<Workout | null>(null)

    const term = normalizeName(query)
    const filtered = term
        ? workouts.filter(
              (workout) =>
                  normalizeName(workout.name).includes(term) ||
                  workout.exercises.some((exercise) =>
                      normalizeName(exercise.name).includes(term),
                  ),
          )
        : workouts

    return (
        <div className="flex h-full flex-col">
            <PageHeader
                title="Histórico"
                description="Todos os treinos registrados, do mais recente para o mais antigo"
            >
                <Button size="sm" onClick={() => navigate("/workouts/new")}>
                    <LuPlus className="mr-1.5 h-3.5 w-3.5" />
                    Novo treino
                </Button>
            </PageHeader>

            <div className="flex-1 overflow-y-auto px-8 py-6">
                <div className="mx-auto max-w-2xl space-y-4">
                    {workouts.length > 0 && (
                        <div className="relative">
                            <LuSearch className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                value={query}
                                onChange={(event) =>
                                    setQuery(event.target.value)
                                }
                                placeholder="Buscar por treino ou exercício..."
                                className="pl-9"
                                aria-label="Buscar no histórico"
                            />
                        </div>
                    )}

                    {workouts.length === 0 ? (
                        <div className="flex flex-col items-center gap-3 py-16 text-center">
                            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10">
                                <LuDumbbell className="h-6 w-6 text-primary" />
                            </div>
                            <p className="text-sm font-semibold">
                                Nenhum treino registrado ainda
                            </p>
                            <Button onClick={() => navigate("/workouts/new")}>
                                <LuPlus className="mr-2 h-4 w-4" />
                                Registrar o primeiro treino
                            </Button>
                        </div>
                    ) : filtered.length === 0 ? (
                        <p className="py-8 text-center text-sm text-muted-foreground">
                            Nenhum treino encontrado para "{query}".
                        </p>
                    ) : (
                        filtered.map((workout) => (
                            <WorkoutCard
                                key={workout.id}
                                workout={workout}
                                onEdit={() =>
                                    navigate(`/workouts/${workout.id}/edit`)
                                }
                                onDelete={() => setToDelete(workout)}
                            />
                        ))
                    )}
                </div>
            </div>

            <DeleteWorkoutDialog
                workout={toDelete}
                onCancel={() => setToDelete(null)}
                onConfirm={(workout) => {
                    removeWorkout(workout.id)
                    setToDelete(null)
                }}
            />
        </div>
    )
}
