import {
    LuCalendarDays,
    LuCheck,
    LuChevronLeft,
    LuChevronRight,
    LuDroplets,
    LuPlus,
    LuTrash2,
} from "react-icons/lu"
import { useMemo, useState, type FormEvent } from "react"

import {
    getNutritionPlan,
    getTrainingPlan,
    saveNutritionPlan,
    saveTrainingPlan,
} from "../../lib/db/database-client"
import type {
    NutritionPlan,
    NutritionPlanItem,
    TrainingPlanItem,
} from "../../types"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs"
import { PageHeader } from "../layout/page-header"
import { todayDate } from "../../lib/workouts"
import { Button } from "../ui/button"
import { Input } from "../ui/input"

function dateValue(date: Date): string {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, "0")
    const day = String(date.getDate()).padStart(2, "0")
    return `${year}-${month}-${day}`
}

function shiftDate(value: string, days: number): string {
    const [year, month, day] = value.split("-").map(Number)
    const date = new Date(year, month - 1, day)
    date.setDate(date.getDate() + days)
    return dateValue(date)
}

function mondayOf(value: string): string {
    const date = new Date(`${value}T12:00:00`)
    const day = (date.getDay() + 6) % 7
    date.setDate(date.getDate() - day)
    return dateValue(date)
}

function displayDate(
    value: string,
    options: Intl.DateTimeFormatOptions,
): string {
    return new Intl.DateTimeFormat("pt-BR", options).format(
        new Date(`${value}T12:00:00`),
    )
}

function newId(): string {
    return crypto.randomUUID()
}

export function PlanningPage() {
    const [plans, setPlans] = useState<TrainingPlanItem[]>(getTrainingPlan)
    const [nutrition, setNutrition] = useState<NutritionPlan>(getNutritionPlan)
    const [weekStart, setWeekStart] = useState(mondayOf(todayDate()))
    const [planName, setPlanName] = useState("")
    const [planDate, setPlanDate] = useState(mondayOf(todayDate()))
    const [waterAmount, setWaterAmount] = useState("250")
    const [nutritionName, setNutritionName] = useState("")
    const [nutritionAmount, setNutritionAmount] = useState("")
    const [nutritionTime, setNutritionTime] = useState("")

    const weekDays = useMemo(
        () =>
            Array.from({ length: 7 }, (_, index) =>
                shiftDate(weekStart, index),
            ),
        [weekStart],
    )
    const weekPlans = plans.filter((item) => weekDays.includes(item.plannedAt))
    const completedThisWeek = weekPlans.filter(
        (item) => item.completedAt,
    ).length
    const waterToday = nutrition.waterEntries
        .filter((entry) => entry.date === todayDate())
        .reduce((total, entry) => total + entry.amountMl, 0)

    const updatePlans = (next: TrainingPlanItem[]): void => {
        setPlans(next)
        saveTrainingPlan(next)
    }

    const updateNutrition = (next: NutritionPlan): void => {
        setNutrition(next)
        saveNutritionPlan(next)
    }

    const moveWeek = (offset: number): void => {
        const nextWeek = shiftDate(weekStart, offset)
        setWeekStart(nextWeek)
        setPlanDate(nextWeek)
    }

    const addPlan = (event: FormEvent<HTMLFormElement>): void => {
        event.preventDefault()
        const name = planName.trim()
        if (!name || !planDate) return
        updatePlans([...plans, { id: newId(), name, plannedAt: planDate }])
        setPlanName("")
    }

    const setPlannedDate = (id: string, plannedAt: string): void => {
        updatePlans(
            plans.map((item) =>
                item.id === id ? { ...item, plannedAt } : item,
            ),
        )
    }

    const completePlan = (id: string, completedAt: string): void => {
        updatePlans(
            plans.map((item) =>
                item.id === id ? { ...item, completedAt } : item,
            ),
        )
    }

    const addNutritionItem = (name?: string): void => {
        const isCustom = name === undefined
        const cleanName = (name ?? nutritionName).trim()
        if (!cleanName) return
        const item: NutritionPlanItem = {
            id: newId(),
            name: cleanName,
            amount: isCustom ? nutritionAmount.trim() : "",
            time: isCustom ? nutritionTime : "",
        }
        updateNutrition({ ...nutrition, items: [...nutrition.items, item] })
        setNutritionName("")
        setNutritionAmount("")
        setNutritionTime("")
    }

    const updateNutritionItem = (
        id: string,
        patch: Partial<NutritionPlanItem>,
    ): void => {
        updateNutrition({
            ...nutrition,
            items: nutrition.items.map((item) =>
                item.id === id ? { ...item, ...patch } : item,
            ),
        })
    }

    return (
        <div className="flex h-full flex-col">
            <PageHeader
                title="Planejamento"
                description="Organize os treinos da semana e acompanhe sua rotina diária."
            />
            <div className="flex-1 overflow-y-auto px-8 py-6">
                <Tabs defaultValue="treinos" className="mx-auto max-w-4xl">
                    <TabsList>
                        <TabsTrigger value="treinos">
                            <LuCalendarDays /> Treinos da semana
                        </TabsTrigger>
                        <TabsTrigger value="nutricao">
                            <LuDroplets /> Alimentação e hidratação
                        </TabsTrigger>
                    </TabsList>
                    <TabsContent value="treinos" className="mt-5 space-y-5">
                        <section className="rounded-xl border border-border/50 bg-card p-5">
                            <div className="mb-4 flex items-center justify-between gap-2">
                                <Button
                                    variant="outline"
                                    size="icon"
                                    aria-label="Semana anterior"
                                    onClick={() => moveWeek(-7)}
                                >
                                    <LuChevronLeft />
                                </Button>
                                <div className="text-center">
                                    <h2 className="font-heading text-lg font-bold">
                                        {displayDate(weekStart, {
                                            day: "numeric",
                                            month: "short",
                                        })}
                                        {" – "}
                                        {displayDate(shiftDate(weekStart, 6), {
                                            day: "numeric",
                                            month: "short",
                                            year: "numeric",
                                        })}
                                    </h2>
                                    <p className="text-xs text-muted-foreground">
                                        {completedThisWeek}/3 treinos concluídos
                                        · meta de 3 dias
                                    </p>
                                </div>
                                <Button
                                    variant="outline"
                                    size="icon"
                                    aria-label="Próxima semana"
                                    onClick={() => moveWeek(7)}
                                >
                                    <LuChevronRight />
                                </Button>
                            </div>
                            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                                {weekDays.map((day) => {
                                    const dayPlans = weekPlans.filter(
                                        (item) => item.plannedAt === day,
                                    )
                                    return (
                                        <div
                                            key={day}
                                            className="min-h-32 rounded-lg border border-border/50 p-3"
                                        >
                                            <p className="mb-2 text-xs font-semibold capitalize text-muted-foreground">
                                                {displayDate(day, {
                                                    weekday: "short",
                                                    day: "numeric",
                                                })}
                                            </p>
                                            {dayPlans.length === 0 ? (
                                                <p className="text-xs text-muted-foreground">
                                                    Sem treino planejado
                                                </p>
                                            ) : (
                                                dayPlans.map((item) => (
                                                    <div
                                                        key={item.id}
                                                        className="mb-2 rounded-md bg-muted/50 p-2"
                                                    >
                                                        <div className="flex items-start justify-between gap-1">
                                                            <span className="text-sm font-medium">
                                                                {item.name}
                                                            </span>
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                className="h-6 w-6 shrink-0 text-muted-foreground"
                                                                aria-label={`Remover ${item.name}`}
                                                                onClick={() =>
                                                                    updatePlans(
                                                                        plans.filter(
                                                                            (
                                                                                plan,
                                                                            ) =>
                                                                                plan.id !==
                                                                                item.id,
                                                                        ),
                                                                    )
                                                                }
                                                            >
                                                                <LuTrash2 className="h-3.5 w-3.5" />
                                                            </Button>
                                                        </div>
                                                        <label className="mt-2 block text-[10px] text-muted-foreground">
                                                            Adiar para
                                                        </label>
                                                        <Input
                                                            type="date"
                                                            className="mt-1 h-8 px-2 text-xs"
                                                            value={
                                                                item.plannedAt
                                                            }
                                                            onChange={(event) =>
                                                                setPlannedDate(
                                                                    item.id,
                                                                    event.target
                                                                        .value,
                                                                )
                                                            }
                                                        />
                                                        {item.completedAt ? (
                                                            <p className="mt-2 flex items-center gap-1 text-xs text-primary">
                                                                <LuCheck />{" "}
                                                                Feito em{" "}
                                                                {displayDate(
                                                                    item.completedAt,
                                                                    {
                                                                        day: "numeric",
                                                                        month: "short",
                                                                    },
                                                                )}
                                                            </p>
                                                        ) : (
                                                            <div className="mt-2 flex items-center gap-1">
                                                                <Input
                                                                    aria-label={`Data em que fez ${item.name}`}
                                                                    type="date"
                                                                    className="h-8 px-2 text-xs"
                                                                    value={
                                                                        item.actualDate ??
                                                                        todayDate()
                                                                    }
                                                                    onChange={(
                                                                        event,
                                                                    ) =>
                                                                        updatePlans(
                                                                            plans.map(
                                                                                (
                                                                                    plan,
                                                                                ) =>
                                                                                    plan.id ===
                                                                                    item.id
                                                                                        ? {
                                                                                              ...plan,
                                                                                              actualDate:
                                                                                                  event
                                                                                                      .target
                                                                                                      .value,
                                                                                          }
                                                                                        : plan,
                                                                            ),
                                                                        )
                                                                    }
                                                                />
                                                                <Button
                                                                    size="sm"
                                                                    className="h-8 px-2"
                                                                    onClick={() =>
                                                                        completePlan(
                                                                            item.id,
                                                                            item.actualDate ??
                                                                                todayDate(),
                                                                        )
                                                                    }
                                                                    aria-label={`Marcar ${item.name} como concluído`}
                                                                >
                                                                    <LuCheck />
                                                                </Button>
                                                            </div>
                                                        )}
                                                    </div>
                                                ))
                                            )}
                                        </div>
                                    )
                                })}
                            </div>
                        </section>
                        <form
                            onSubmit={addPlan}
                            className="grid gap-3 rounded-xl border border-border/50 bg-card p-5 sm:grid-cols-[1fr_180px_auto] sm:items-end"
                        >
                            <div>
                                <label
                                    htmlFor="plan-name"
                                    className="mb-1.5 block text-sm font-medium"
                                >
                                    Treino
                                </label>
                                <Input
                                    id="plan-name"
                                    value={planName}
                                    onChange={(event) =>
                                        setPlanName(event.target.value)
                                    }
                                    placeholder="Ex.: Treino A — superiores"
                                    required
                                />
                            </div>
                            <div>
                                <label
                                    htmlFor="plan-date"
                                    className="mb-1.5 block text-sm font-medium"
                                >
                                    Dia planejado
                                </label>
                                <Input
                                    id="plan-date"
                                    type="date"
                                    value={planDate}
                                    onChange={(event) =>
                                        setPlanDate(event.target.value)
                                    }
                                    required
                                />
                            </div>
                            <Button type="submit">
                                <LuPlus className="mr-1.5 h-4 w-4" /> Adicionar
                            </Button>
                        </form>
                        <p className="text-xs text-muted-foreground">
                            Você pode mover um treino para outro dia e registrar
                            a data real em que o concluiu.
                        </p>
                    </TabsContent>
                    <TabsContent value="nutricao" className="mt-5 space-y-5">
                        <section className="rounded-xl border border-border/50 bg-card p-5">
                            <div className="mb-4 flex items-center gap-2">
                                <LuDroplets className="h-5 w-5 text-primary" />
                                <h2 className="font-heading text-lg font-bold">
                                    Água de hoje
                                </h2>
                            </div>
                            <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                                <div>
                                    <label
                                        htmlFor="water-goal"
                                        className="mb-1.5 block text-sm font-medium"
                                    >
                                        Meta diária (ml)
                                    </label>
                                    <Input
                                        id="water-goal"
                                        type="number"
                                        min="0"
                                        step="100"
                                        placeholder="Defina sua meta"
                                        value={nutrition.waterGoalMl ?? ""}
                                        onChange={(event) =>
                                            updateNutrition({
                                                ...nutrition,
                                                waterGoalMl: event.target.value
                                                    ? Number(event.target.value)
                                                    : undefined,
                                            })
                                        }
                                    />
                                </div>
                                <div>
                                    <label
                                        htmlFor="water-amount"
                                        className="mb-1.5 block text-sm font-medium"
                                    >
                                        Adicionar água (ml)
                                    </label>
                                    <Input
                                        id="water-amount"
                                        type="number"
                                        min="1"
                                        value={waterAmount}
                                        onChange={(event) =>
                                            setWaterAmount(event.target.value)
                                        }
                                    />
                                </div>
                                <Button
                                    onClick={() => {
                                        const amountMl = Number(waterAmount)
                                        if (amountMl > 0)
                                            updateNutrition({
                                                ...nutrition,
                                                waterEntries: [
                                                    ...nutrition.waterEntries,
                                                    {
                                                        id: newId(),
                                                        date: todayDate(),
                                                        amountMl,
                                                    },
                                                ],
                                            })
                                    }}
                                >
                                    Registrar
                                </Button>
                            </div>
                            <p className="mt-4 text-sm">
                                <strong>
                                    {waterToday.toLocaleString("pt-BR")} ml
                                </strong>
                                {nutrition.waterGoalMl
                                    ? ` de ${nutrition.waterGoalMl.toLocaleString("pt-BR")} ml`
                                    : " registrados hoje"}
                            </p>
                            {nutrition.waterGoalMl ? (
                                <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                                    <div
                                        className="h-full rounded-full bg-primary transition-all"
                                        style={{
                                            width: `${Math.min(100, (waterToday / nutrition.waterGoalMl) * 100)}%`,
                                        }}
                                    />
                                </div>
                            ) : null}
                        </section>
                        <section className="space-y-4 rounded-xl border border-border/50 bg-card p-5">
                            <div>
                                <h2 className="font-heading text-lg font-bold">
                                    Rotina de suplementos e vitamina
                                </h2>
                                <p className="text-sm text-muted-foreground">
                                    Defina porção e horário conforme sua rotina.
                                    O app não sugere doses.
                                </p>
                            </div>
                            {nutrition.items.length === 0 ? (
                                <p className="text-sm text-muted-foreground">
                                    Adicione creatina, hipercalórico ou vitamina
                                    de banana para planejar sua rotina.
                                </p>
                            ) : (
                                nutrition.items.map((item) => (
                                    <div
                                        key={item.id}
                                        className="grid gap-2 rounded-lg border border-border/50 p-3 sm:grid-cols-[1fr_1fr_130px_auto] sm:items-center"
                                    >
                                        <Input
                                            aria-label="Nome do suplemento ou refeição"
                                            value={item.name}
                                            onChange={(event) =>
                                                updateNutritionItem(item.id, {
                                                    name: event.target.value,
                                                })
                                            }
                                        />
                                        <Input
                                            aria-label="Porção ou dose definida pelo usuário"
                                            value={item.amount}
                                            placeholder="Porção / dose"
                                            onChange={(event) =>
                                                updateNutritionItem(item.id, {
                                                    amount: event.target.value,
                                                })
                                            }
                                        />
                                        <Input
                                            aria-label="Horário planejado"
                                            type="time"
                                            value={item.time}
                                            onChange={(event) =>
                                                updateNutritionItem(item.id, {
                                                    time: event.target.value,
                                                })
                                            }
                                        />
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            className="text-destructive"
                                            aria-label={`Remover ${item.name}`}
                                            onClick={() =>
                                                updateNutrition({
                                                    ...nutrition,
                                                    items: nutrition.items.filter(
                                                        (entry) =>
                                                            entry.id !==
                                                            item.id,
                                                    ),
                                                })
                                            }
                                        >
                                            <LuTrash2 />
                                        </Button>
                                        <Button
                                            variant={
                                                item.completedDates?.includes(
                                                    todayDate(),
                                                )
                                                    ? "default"
                                                    : "outline"
                                            }
                                            size="sm"
                                            className="sm:col-span-4 sm:justify-self-end"
                                            onClick={() => {
                                                const date = todayDate()
                                                const completedDates =
                                                    item.completedDates ?? []
                                                updateNutritionItem(item.id, {
                                                    completedDates:
                                                        completedDates.includes(
                                                            date,
                                                        )
                                                            ? completedDates.filter(
                                                                  (entry) =>
                                                                      entry !==
                                                                      date,
                                                              )
                                                            : [
                                                                  ...completedDates,
                                                                  date,
                                                              ],
                                                })
                                            }}
                                        >
                                            <LuCheck className="mr-1.5 h-4 w-4" />
                                            {item.completedDates?.includes(
                                                todayDate(),
                                            )
                                                ? "Feito hoje"
                                                : "Registrar hoje"}
                                        </Button>
                                    </div>
                                ))
                            )}
                            <div className="grid gap-2 sm:grid-cols-[1fr_1fr_130px_auto] sm:items-end">
                                <div>
                                    <label
                                        htmlFor="nutrition-name"
                                        className="mb-1.5 block text-sm font-medium"
                                    >
                                        Adicionar item
                                    </label>
                                    <Input
                                        id="nutrition-name"
                                        value={nutritionName}
                                        onChange={(event) =>
                                            setNutritionName(event.target.value)
                                        }
                                        placeholder="Creatina, hipercalórico..."
                                    />
                                </div>
                                <div>
                                    <label
                                        htmlFor="nutrition-amount"
                                        className="mb-1.5 block text-sm font-medium"
                                    >
                                        Porção (opcional)
                                    </label>
                                    <Input
                                        id="nutrition-amount"
                                        value={nutritionAmount}
                                        onChange={(event) =>
                                            setNutritionAmount(
                                                event.target.value,
                                            )
                                        }
                                        placeholder="Ex.: conforme seu plano"
                                    />
                                </div>
                                <div>
                                    <label
                                        htmlFor="nutrition-time"
                                        className="mb-1.5 block text-sm font-medium"
                                    >
                                        Horário (opcional)
                                    </label>
                                    <Input
                                        id="nutrition-time"
                                        type="time"
                                        value={nutritionTime}
                                        onChange={(event) =>
                                            setNutritionTime(event.target.value)
                                        }
                                    />
                                </div>
                                <Button onClick={() => addNutritionItem()}>
                                    <LuPlus className="mr-1 h-4 w-4" />{" "}
                                    Adicionar
                                </Button>
                            </div>
                            <div className="flex flex-wrap gap-2 border-t border-border/50 pt-4">
                                {[
                                    "Creatina",
                                    "Hipercalórico",
                                    "Vitamina de banana",
                                ].map((name) => (
                                    <Button
                                        key={name}
                                        variant="outline"
                                        size="sm"
                                        onClick={() => addNutritionItem(name)}
                                    >
                                        <LuPlus className="mr-1 h-3.5 w-3.5" />
                                        {name}
                                    </Button>
                                ))}
                            </div>
                        </section>
                    </TabsContent>
                </Tabs>
            </div>
        </div>
    )
}
