import { LuPencil, LuPlus, LuScale, LuTrash2, LuUtensils } from "react-icons/lu"
import { useEffect, useMemo, useState, type FormEvent } from "react"

import {
    createFoodEntry,
    deleteBodyWeightEntry,
    deleteFoodEntry,
    getBodyWeightEntries,
    getFoodEntries,
    saveBodyWeightEntry,
    updateFoodEntry,
} from "../../lib/db/database-client"
import { onExternalChange } from "../../lib/db/external-changes"
import type { BodyWeightEntry, FoodEntry } from "../../types"
import { localDateTime } from "../../schemas/wellness"
import { PageHeader } from "../layout/page-header"
import { todayDate } from "../../lib/workouts"
import { Textarea } from "../ui/textarea"
import { Button } from "../ui/button"
import { Input } from "../ui/input"

function localDateTimeNow(): string {
    return localDateTime()
}

function formattedDate(value: string): string {
    const [year, month, day] = value.split("-").map(Number)
    return new Intl.DateTimeFormat("pt-BR", {
        day: "2-digit",
        month: "long",
        year: "numeric",
    }).format(new Date(year, month - 1, day, 12))
}

function formattedDateTime(value: string): string {
    const date = new Date(value)
    return Number.isNaN(date.getTime())
        ? value
        : new Intl.DateTimeFormat("pt-BR", {
              day: "2-digit",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
          }).format(date)
}

function loadWeights(): BodyWeightEntry[] {
    return getBodyWeightEntries()
}

function loadFood(): FoodEntry[] {
    return getFoodEntries()
}

export function WellnessLogPage() {
    const [weights, setWeights] = useState(loadWeights)
    const [foodEntries, setFoodEntries] = useState(loadFood)
    const [weightDate, setWeightDate] = useState(todayDate())
    const [weightKg, setWeightKg] = useState("")
    const [weightToDelete, setWeightToDelete] = useState<string | null>(null)
    const [foodDescription, setFoodDescription] = useState("")
    const [foodRecordedAt, setFoodRecordedAt] = useState(localDateTimeNow)
    const [editingFoodId, setEditingFoodId] = useState<string | null>(null)
    const [editingDescription, setEditingDescription] = useState("")
    const [editingRecordedAt, setEditingRecordedAt] = useState("")
    const [foodToDelete, setFoodToDelete] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)

    const currentWeight = useMemo(
        () => weights.find((entry) => entry.date === weightDate),
        [weightDate, weights],
    )

    useEffect(() => {
        setWeightKg(currentWeight ? String(currentWeight.weightKg) : "")
    }, [currentWeight])

    useEffect(
        () =>
            onExternalChange(() => {
                setWeights(loadWeights())
                setFoodEntries(loadFood())
            }),
        [],
    )

    const saveWeight = (event: FormEvent<HTMLFormElement>): void => {
        event.preventDefault()
        const value = Number(weightKg.replace(",", "."))
        if (
            !weightDate ||
            !Number.isFinite(value) ||
            value <= 0 ||
            value > 999
        ) {
            setError("Informe uma data e um peso válido em kg.")
            return
        }
        saveBodyWeightEntry(weightDate, value)
        setWeights(loadWeights())
        setError(null)
    }

    const removeWeight = (id: string): void => {
        deleteBodyWeightEntry(id)
        setWeights(loadWeights())
        if (currentWeight?.id === id) setWeightKg("")
        setWeightToDelete(null)
    }

    const addFood = (event: FormEvent<HTMLFormElement>): void => {
        event.preventDefault()
        const description = foodDescription.trim()
        if (!description || !foodRecordedAt) {
            setError("Informe o que comeu e a data e hora.")
            return
        }
        createFoodEntry(description, foodRecordedAt)
        setFoodEntries(loadFood())
        setFoodDescription("")
        setFoodRecordedAt(localDateTimeNow())
        setError(null)
    }

    const beginFoodEdit = (entry: FoodEntry): void => {
        setEditingFoodId(entry.id)
        setEditingDescription(entry.description)
        setEditingRecordedAt(entry.recordedAt)
        setFoodToDelete(null)
    }

    const saveFoodEdit = (id: string): void => {
        if (!editingDescription.trim() || !editingRecordedAt) {
            setError("Informe a descrição e a data e hora.")
            return
        }
        updateFoodEntry(id, editingDescription, editingRecordedAt)
        setFoodEntries(loadFood())
        setEditingFoodId(null)
        setError(null)
    }

    const removeFood = (id: string): void => {
        deleteFoodEntry(id)
        setFoodEntries(loadFood())
        setFoodToDelete(null)
        if (editingFoodId === id) setEditingFoodId(null)
    }

    return (
        <div className="flex h-full flex-col">
            <PageHeader
                title="Diário"
                description="Acompanhe seu peso ao acordar e anote sua alimentação, sem contagens ou metas obrigatórias."
            />
            <main className="flex-1 space-y-6 overflow-y-auto px-8 py-6">
                {error && (
                    <p
                        role="alert"
                        className="mx-auto w-full max-w-4xl text-sm text-destructive"
                    >
                        {error}
                    </p>
                )}
                <section className="mx-auto w-full max-w-4xl rounded-xl border border-border/50 bg-card p-5">
                    <div className="mb-5 flex items-center gap-3">
                        <div className="rounded-lg bg-primary/10 p-2 text-primary">
                            <LuScale className="h-5 w-5" />
                        </div>
                        <div>
                            <h2 className="font-heading text-lg font-bold">
                                Peso em jejum
                            </h2>
                            <p className="text-sm text-muted-foreground">
                                Opcional. Um registro por dia, que você pode
                                corrigir ou apagar.
                            </p>
                        </div>
                    </div>

                    <form
                        onSubmit={saveWeight}
                        className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
                    >
                        <div>
                            <label
                                htmlFor="weight-date"
                                className="mb-1.5 block text-sm font-medium"
                            >
                                Dia
                            </label>
                            <Input
                                id="weight-date"
                                type="date"
                                value={weightDate}
                                onChange={(event) =>
                                    setWeightDate(event.target.value)
                                }
                                required
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="weight-kg"
                                className="mb-1.5 block text-sm font-medium"
                            >
                                Peso (kg)
                            </label>
                            <Input
                                id="weight-kg"
                                type="text"
                                inputMode="decimal"
                                pattern="[0-9]+([,.][0-9]+)?"
                                maxLength={7}
                                value={weightKg}
                                onChange={(event) =>
                                    setWeightKg(event.target.value)
                                }
                                placeholder="Ex.: 72,4"
                                required
                            />
                        </div>
                        <Button type="submit">
                            {currentWeight ? "Corrigir peso" : "Registrar peso"}
                        </Button>
                    </form>

                    {weights.length > 0 ? (
                        <div className="mt-6 overflow-x-auto">
                            <h3 className="mb-2 text-sm font-semibold">
                                Histórico
                            </h3>
                            <div className="divide-y divide-border/50 rounded-lg border border-border/50">
                                {weights.map((entry) => (
                                    <div
                                        key={entry.id}
                                        className="flex items-center justify-between gap-3 px-3 py-2.5"
                                    >
                                        <button
                                            type="button"
                                            className="flex flex-1 items-center justify-between gap-3 text-left text-sm hover:text-primary"
                                            onClick={() => {
                                                setWeightDate(entry.date)
                                                setWeightKg(
                                                    String(entry.weightKg),
                                                )
                                            }}
                                        >
                                            <span>
                                                {formattedDate(entry.date)}
                                            </span>
                                            <span className="font-semibold tabular-nums">
                                                {entry.weightKg.toLocaleString(
                                                    "pt-BR",
                                                )}{" "}
                                                kg
                                            </span>
                                        </button>
                                        {weightToDelete === entry.id ? (
                                            <>
                                                <span className="text-xs text-muted-foreground">
                                                    Apagar?
                                                </span>
                                                <Button
                                                    type="button"
                                                    variant="destructive"
                                                    size="sm"
                                                    onClick={() =>
                                                        removeWeight(entry.id)
                                                    }
                                                >
                                                    Apagar
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() =>
                                                        setWeightToDelete(null)
                                                    }
                                                >
                                                    Cancelar
                                                </Button>
                                            </>
                                        ) : (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                aria-label={`Apagar peso de ${formattedDate(entry.date)}`}
                                                onClick={() =>
                                                    setWeightToDelete(entry.id)
                                                }
                                            >
                                                <LuTrash2 />
                                            </Button>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <p className="mt-5 text-sm text-muted-foreground">
                            Nenhum peso registrado. Você pode pular qualquer
                            dia.
                        </p>
                    )}
                </section>

                <section className="mx-auto w-full max-w-4xl rounded-xl border border-border/50 bg-card p-5">
                    <div className="mb-5 flex items-center gap-3">
                        <div className="rounded-lg bg-primary/10 p-2 text-primary">
                            <LuUtensils className="h-5 w-5" />
                        </div>
                        <div>
                            <h2 className="font-heading text-lg font-bold">
                                Alimentação
                            </h2>
                            <p className="text-sm text-muted-foreground">
                                Anote em texto livre o que comeu. Data e hora
                                são preenchidas automaticamente e podem ser
                                ajustadas.
                            </p>
                        </div>
                    </div>

                    <form onSubmit={addFood} className="space-y-3">
                        <div>
                            <label
                                htmlFor="food-description"
                                className="mb-1.5 block text-sm font-medium"
                            >
                                O que você comeu?
                            </label>
                            <Textarea
                                id="food-description"
                                value={foodDescription}
                                onChange={(event) =>
                                    setFoodDescription(event.target.value)
                                }
                                placeholder="Ex.: arroz, feijão e frango no almoço"
                                maxLength={2000}
                                required
                            />
                        </div>
                        <div className="flex flex-wrap items-end gap-3">
                            <div className="w-full max-w-xs">
                                <label
                                    htmlFor="food-recorded-at"
                                    className="mb-1.5 block text-sm font-medium"
                                >
                                    Data e hora
                                </label>
                                <Input
                                    id="food-recorded-at"
                                    type="datetime-local"
                                    value={foodRecordedAt}
                                    onChange={(event) =>
                                        setFoodRecordedAt(event.target.value)
                                    }
                                    required
                                />
                            </div>
                            <Button type="submit">
                                <LuPlus /> Registrar alimentação
                            </Button>
                        </div>
                    </form>

                    <div className="mt-6 space-y-3">
                        <h3 className="text-sm font-semibold">
                            Registros recentes
                        </h3>
                        {foodEntries.length === 0 ? (
                            <p className="rounded-lg border border-dashed border-border/60 p-4 text-sm text-muted-foreground">
                                Nenhum registro de alimentação ainda.
                            </p>
                        ) : (
                            foodEntries.map((entry) => (
                                <article
                                    key={entry.id}
                                    className="rounded-lg border border-border/50 p-3"
                                >
                                    {editingFoodId === entry.id ? (
                                        <div className="space-y-3">
                                            <Textarea
                                                value={editingDescription}
                                                onChange={(event) =>
                                                    setEditingDescription(
                                                        event.target.value,
                                                    )
                                                }
                                                maxLength={2000}
                                                aria-label="Descrição da alimentação"
                                            />
                                            <Input
                                                type="datetime-local"
                                                value={editingRecordedAt}
                                                onChange={(event) =>
                                                    setEditingRecordedAt(
                                                        event.target.value,
                                                    )
                                                }
                                                aria-label="Data e hora da alimentação"
                                            />
                                            <div className="flex gap-2">
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    onClick={() =>
                                                        saveFoodEdit(entry.id)
                                                    }
                                                >
                                                    Salvar alterações
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() =>
                                                        setEditingFoodId(null)
                                                    }
                                                >
                                                    Cancelar
                                                </Button>
                                            </div>
                                        </div>
                                    ) : (
                                        <>
                                            <p className="whitespace-pre-wrap text-sm">
                                                {entry.description}
                                            </p>
                                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                                <time
                                                    className="text-xs text-muted-foreground"
                                                    dateTime={entry.recordedAt}
                                                >
                                                    {formattedDateTime(
                                                        entry.recordedAt,
                                                    )}
                                                </time>
                                                <div className="flex gap-1">
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={() =>
                                                            beginFoodEdit(entry)
                                                        }
                                                    >
                                                        <LuPencil /> Editar
                                                    </Button>
                                                    {foodToDelete ===
                                                    entry.id ? (
                                                        <>
                                                            <Button
                                                                type="button"
                                                                variant="destructive"
                                                                size="sm"
                                                                onClick={() =>
                                                                    removeFood(
                                                                        entry.id,
                                                                    )
                                                                }
                                                            >
                                                                Confirmar
                                                                exclusão
                                                            </Button>
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="sm"
                                                                onClick={() =>
                                                                    setFoodToDelete(
                                                                        null,
                                                                    )
                                                                }
                                                            >
                                                                Cancelar
                                                            </Button>
                                                        </>
                                                    ) : (
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={() =>
                                                                setFoodToDelete(
                                                                    entry.id,
                                                                )
                                                            }
                                                        >
                                                            <LuTrash2 /> Apagar
                                                        </Button>
                                                    )}
                                                </div>
                                            </div>
                                        </>
                                    )}
                                </article>
                            ))
                        )}
                    </div>
                </section>
            </main>
        </div>
    )
}
