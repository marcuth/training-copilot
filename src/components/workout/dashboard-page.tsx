import {
    LuActivity,
    LuCalendarDays,
    LuDumbbell,
    LuPlus,
    LuTrophy,
    LuWeight,
} from "react-icons/lu"
import { useNavigate } from "react-router-dom"
import type { IconType } from "react-icons"
import { useMemo } from "react"

import {
    computeStats,
    formatDate,
    formatKg,
    summarizeExercises,
} from "../../lib/workouts"
import { useWorkouts } from "../../contexts/workouts-context"
import { PageHeader } from "../layout/page-header"
import { WorkoutCard } from "./workout-card"
import { Button } from "../ui/button"

const RECENT_COUNT = 3
const RECORD_COUNT = 5

function StatCard({
    icon: Icon,
    label,
    value,
    hint,
}: {
    icon: IconType
    label: string
    value: string
    hint?: string
}) {
    return (
        <div className="rounded-xl border border-border/50 bg-card p-4">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Icon className="h-4 w-4 text-primary" />
                {label}
            </div>
            <p className="mt-2 font-heading text-2xl font-bold tabular-nums">
                {value}
            </p>
            {hint && (
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {hint}
                </p>
            )}
        </div>
    )
}

export function DashboardPage() {
    const { workouts } = useWorkouts()
    const navigate = useNavigate()

    const stats = useMemo(() => computeStats(workouts), [workouts])
    const records = useMemo(
        () =>
            summarizeExercises(workouts)
                .filter((exercise) => exercise.maxWeightKg > 0)
                .sort(
                    (a, b) =>
                        b.bestEstimatedOneRepMax - a.bestEstimatedOneRepMax,
                )
                .slice(0, RECORD_COUNT),
        [workouts],
    )

    return (
        <div className="flex h-full flex-col">
            <PageHeader
                title="Visão Geral"
                description="Seu progresso e os treinos mais recentes"
            >
                <Button size="sm" onClick={() => navigate("/workouts/new")}>
                    <LuPlus className="mr-1.5 h-3.5 w-3.5" />
                    Registrar treino
                </Button>
            </PageHeader>

            <div className="flex-1 overflow-y-auto px-8 py-6">
                <div className="@container mx-auto max-w-3xl space-y-6">
                    {workouts.length === 0 ? (
                        <div className="flex flex-col items-center gap-4 py-16 text-center">
                            <img
                                src="/logo.svg"
                                alt="Training Copilot"
                                className="h-20 w-20 drop-shadow-lg"
                            />
                            <h2 className="font-heading text-3xl font-bold tracking-tight">
                                Training Copilot
                            </h2>
                            <p className="max-w-md text-muted-foreground leading-relaxed">
                                Registre seus treinos com exercícios, séries,
                                repetições e cargas, acompanhe sua evolução e
                                converse com uma IA que conhece o seu histórico
                                — 100% local e privado.
                            </p>
                            <Button
                                size="lg"
                                className="gap-2"
                                onClick={() => navigate("/workouts/new")}
                            >
                                <LuDumbbell className="h-5 w-5" />
                                Registrar meu primeiro treino
                            </Button>
                        </div>
                    ) : (
                        <>
                            <div className="grid grid-cols-2 gap-3 @lg:grid-cols-4">
                                <StatCard
                                    icon={LuDumbbell}
                                    label="Treinos"
                                    value={String(stats.totalWorkouts)}
                                    hint={`Último em ${formatDate(stats.lastWorkoutAt ?? "")}`}
                                />
                                <StatCard
                                    icon={LuCalendarDays}
                                    label="Últimos 7 dias"
                                    value={String(stats.workoutsLast7Days)}
                                    hint={`${stats.workoutsLast30Days} nos últimos 30 dias`}
                                />
                                <StatCard
                                    icon={LuActivity}
                                    label="Séries"
                                    value={String(stats.totalSets)}
                                />
                                <StatCard
                                    icon={LuWeight}
                                    label="Volume total"
                                    value={`${formatKg(Math.round(stats.totalVolume))} kg`}
                                />
                            </div>

                            {records.length > 0 && (
                                <div className="space-y-3 rounded-xl border border-border/50 bg-card p-6">
                                    <h2 className="flex items-center gap-2 font-heading text-lg font-bold">
                                        <LuTrophy className="h-4 w-4 text-primary" />
                                        Melhores marcas
                                    </h2>
                                    <div className="divide-y divide-border/50">
                                        {records.map((exercise) => (
                                            <div
                                                key={exercise.name}
                                                className="flex items-center justify-between gap-3 py-2 text-sm"
                                            >
                                                <span className="truncate font-medium">
                                                    {exercise.name}
                                                </span>
                                                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                                    máx.{" "}
                                                    {formatKg(
                                                        exercise.maxWeightKg,
                                                    )}{" "}
                                                    kg · 1RM est.{" "}
                                                    {formatKg(
                                                        Math.round(
                                                            exercise.bestEstimatedOneRepMax,
                                                        ),
                                                    )}{" "}
                                                    kg
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="space-y-3">
                                <div className="flex items-center justify-between">
                                    <h2 className="font-heading text-lg font-bold">
                                        Treinos recentes
                                    </h2>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => navigate("/workouts")}
                                    >
                                        Ver histórico
                                    </Button>
                                </div>
                                {workouts
                                    .slice(0, RECENT_COUNT)
                                    .map((workout) => (
                                        <WorkoutCard
                                            key={workout.id}
                                            workout={workout}
                                        />
                                    ))}
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    )
}
