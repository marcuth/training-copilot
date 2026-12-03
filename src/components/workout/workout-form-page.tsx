import {
    Controller,
    useFieldArray,
    useForm,
    useWatch,
    type Control,
    type FieldErrors,
    type UseFormRegister,
} from "react-hook-form"
import {
    LuCheck,
    LuClipboardPaste,
    LuPlus,
    LuTrash2,
    LuX,
} from "react-icons/lu"
import { useNavigate, useParams } from "react-router-dom"
import { zodResolver } from "@hookform/resolvers/zod"
import { useState } from "react"

import { workoutSchema, type WorkoutInput } from "../../schemas/workout"
import type { ParsedWorkoutText } from "../../lib/workout-text"
import { todayDate, workoutToInput } from "../../lib/workouts"
import { useWorkouts } from "../../contexts/workouts-context"
import { useCatalog } from "../../contexts/catalog-context"
import { PasteWorkoutDialog } from "./paste-workout-dialog"
import { findCatalogExercise } from "../../lib/catalog"
import { PageHeader } from "../layout/page-header"
import { Checkbox } from "../ui/checkbox"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "../ui/select"
import { Textarea } from "../ui/textarea"
import { Button } from "../ui/button"
import { Input } from "../ui/input"
import { Label } from "../ui/label"

const EMPTY_SET = { reps: 10, weightKg: 0 }
const SET_GRID = "grid grid-cols-[1.5rem_1fr_1fr_1fr_3rem_3rem_2rem] gap-2"
const EMPTY_EXERCISE = { name: "", notes: "", sets: [EMPTY_SET] }

const optionalNumber = (value: unknown): number | undefined =>
    value === "" || value === null || value === undefined
        ? undefined
        : Number(value)

function FieldError({ message }: { message?: string }) {
    if (!message) return null
    return <p className="text-xs text-destructive">{message}</p>
}

interface ExerciseFieldsProps {
    index: number
    control: Control<WorkoutInput>
    register: UseFormRegister<WorkoutInput>
    errors: FieldErrors<WorkoutInput>
    onRemove: () => void
    canRemove: boolean
}

function ExerciseFields({
    index,
    control,
    register,
    errors,
    onRemove,
    canRemove,
}: ExerciseFieldsProps) {
    const sets = useFieldArray({ control, name: `exercises.${index}.sets` })
    const { catalog } = useCatalog()
    const name = useWatch({ control, name: `exercises.${index}.name` })
    const linked = name?.trim() ? findCatalogExercise(catalog, name) : undefined
    const catalogExercises = [...catalog].sort((a, b) =>
        a.name.localeCompare(b.name, "pt-BR"),
    )
    const exerciseErrors = errors.exercises?.[index]

    return (
        <div className="space-y-4 rounded-xl border border-border/50 bg-card p-6">
            <div className="flex items-start gap-3">
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <Label htmlFor={`exercise-${index}`}>
                        Exercício {index + 1}{" "}
                        <span className="text-destructive">*</span>
                    </Label>
                    <Controller
                        control={control}
                        name={`exercises.${index}.name`}
                        render={({ field }) => (
                            <Select
                                value={field.value || undefined}
                                onValueChange={field.onChange}
                            >
                                <SelectTrigger
                                    id={`exercise-${index}`}
                                    ref={field.ref}
                                    onBlur={field.onBlur}
                                    aria-invalid={!!exerciseErrors?.name}
                                    className="w-full"
                                >
                                    <SelectValue placeholder="Selecione do catálogo" />
                                </SelectTrigger>
                                <SelectContent>
                                    {catalogExercises.map((exercise) => (
                                        <SelectItem
                                            key={exercise.id}
                                            value={exercise.name}
                                        >
                                            {exercise.name} — {exercise.muscleGroup}
                                        </SelectItem>
                                    ))}
                                    {name?.trim() && !linked && (
                                        <SelectItem value={name} disabled>
                                            {name} — cadastre no catálogo primeiro
                                        </SelectItem>
                                    )}
                                </SelectContent>
                            </Select>
                        )}
                    />
                    <FieldError message={exerciseErrors?.name?.message} />
                    {name?.trim() && !linked && (
                        <p className="text-xs text-muted-foreground">
                            Cadastre este exercício no Catálogo antes de salvar
                            o treino.
                        </p>
                    )}
                </div>
                {canRemove && (
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="mt-6 h-8 w-8 text-destructive"
                        onClick={onRemove}
                        aria-label={`Remover exercício ${index + 1}`}
                    >
                        <LuTrash2 className="h-4 w-4" />
                    </Button>
                )}
            </div>

            <div className="space-y-2">
                <div
                    className={`${SET_GRID} text-xs font-medium text-muted-foreground`}
                >
                    <span>#</span>
                    <span>Repetições</span>
                    <span>Carga (kg)</span>
                    <span>Duração (s)</span>
                    <span>Falha</span>
                    <span>Unilat.</span>
                    <span />
                </div>
                {sets.fields.map((field, setIndex) => {
                    const setErrors = exerciseErrors?.sets?.[setIndex]
                    const path = `exercises.${index}.sets.${setIndex}` as const
                    return (
                        <div key={field.id} className="space-y-1">
                            <div className={`${SET_GRID} items-center`}>
                                <span className="text-sm tabular-nums text-muted-foreground">
                                    {setIndex + 1}
                                </span>
                                <Input
                                    type="number"
                                    inputMode="numeric"
                                    min={1}
                                    aria-label={`Repetições da série ${setIndex + 1}`}
                                    aria-invalid={!!setErrors?.reps}
                                    {...register(`${path}.reps`, {
                                        setValueAs: optionalNumber,
                                    })}
                                />
                                <Input
                                    type="number"
                                    inputMode="decimal"
                                    step="0.5"
                                    min={0}
                                    aria-label={`Carga da série ${setIndex + 1}`}
                                    aria-invalid={!!setErrors?.weightKg}
                                    {...register(`${path}.weightKg`, {
                                        valueAsNumber: true,
                                    })}
                                />
                                <Input
                                    type="number"
                                    inputMode="numeric"
                                    min={1}
                                    placeholder="—"
                                    aria-label={`Duração em segundos da série ${setIndex + 1}`}
                                    aria-invalid={!!setErrors?.durationSeconds}
                                    {...register(`${path}.durationSeconds`, {
                                        setValueAs: optionalNumber,
                                    })}
                                />
                                <Controller
                                    control={control}
                                    name={`${path}.toFailure`}
                                    render={({ field: flag }) => (
                                        <Checkbox
                                            checked={flag.value === true}
                                            onCheckedChange={(checked) =>
                                                flag.onChange(
                                                    checked === true ||
                                                        undefined,
                                                )
                                            }
                                            aria-label={`Série ${setIndex + 1} até a falha`}
                                        />
                                    )}
                                />
                                <Controller
                                    control={control}
                                    name={`${path}.unilateral`}
                                    render={({ field: flag }) => (
                                        <Checkbox
                                            checked={flag.value === true}
                                            onCheckedChange={(checked) =>
                                                flag.onChange(
                                                    checked === true ||
                                                        undefined,
                                                )
                                            }
                                            aria-label={`Série ${setIndex + 1} unilateral`}
                                        />
                                    )}
                                />
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8"
                                    disabled={sets.fields.length === 1}
                                    onClick={() => sets.remove(setIndex)}
                                    aria-label={`Remover série ${setIndex + 1}`}
                                >
                                    <LuX className="h-4 w-4" />
                                </Button>
                            </div>
                            <FieldError
                                message={
                                    setErrors?.reps?.message ??
                                    setErrors?.weightKg?.message ??
                                    setErrors?.durationSeconds?.message
                                }
                            />
                        </div>
                    )
                })}
                <FieldError message={exerciseErrors?.sets?.root?.message} />
                <FieldError message={exerciseErrors?.sets?.message} />
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                        // repete a série anterior: o mais comum é manter a carga
                        const last = sets.fields[sets.fields.length - 1]
                        sets.append(
                            last
                                ? {
                                      reps: last.reps,
                                      weightKg: last.weightKg,
                                      durationSeconds: last.durationSeconds,
                                  }
                                : EMPTY_SET,
                        )
                    }}
                >
                    <LuPlus className="mr-1.5 h-3.5 w-3.5" />
                    Adicionar série
                </Button>
            </div>

            <div className="flex flex-col gap-1.5">
                <Label htmlFor={`exercise-notes-${index}`}>Observações</Label>
                <Input
                    id={`exercise-notes-${index}`}
                    placeholder="Ex: pegada fechada, última série até a falha"
                    {...register(`exercises.${index}.notes`)}
                />
            </div>
        </div>
    )
}

export function WorkoutFormPage() {
    const { workoutId } = useParams()
    const navigate = useNavigate()
    const { workouts, addWorkout, editWorkout } = useWorkouts()
    const existing = workoutId
        ? workouts.find((workout) => workout.id === workoutId)
        : undefined

    const form = useForm<WorkoutInput>({
        resolver: zodResolver(workoutSchema),
        defaultValues: existing
            ? workoutToInput(existing)
            : {
                  name: "",
                  performedAt: todayDate(),
                  notes: "",
                  exercises: [EMPTY_EXERCISE],
              },
    })
    const {
        register,
        control,
        handleSubmit,
        setError,
        formState: { errors, isSubmitting },
    } = form
    const exercises = useFieldArray({ control, name: "exercises" })
    const [pasteOpen, setPasteOpen] = useState(false)

    // Preenche o formulário com o texto colado; o que o texto não diz fica como estava
    const applyParsed = (parsed: ParsedWorkoutText): void => {
        const current = form.getValues()
        form.reset({
            name: parsed.name ?? current.name,
            performedAt: parsed.performedAt ?? current.performedAt,
            durationMinutes: parsed.durationMinutes ?? current.durationMinutes,
            notes: parsed.notes ?? current.notes,
            exercises: parsed.exercises,
        })
    }

    // O formulário de treino só aceita exercícios já cadastrados no catálogo.
    const { catalog } = useCatalog()
    if (workoutId && !existing) {
        return (
            <div className="flex h-full flex-col items-center justify-center gap-3">
                <p className="text-muted-foreground">Treino não encontrado</p>
                <Button variant="outline" onClick={() => navigate("/workouts")}>
                    Voltar ao histórico
                </Button>
            </div>
        )
    }

    const onSubmit = (data: WorkoutInput): void => {
        const unlinkedIndex = data.exercises.findIndex(
            (exercise) => !findCatalogExercise(catalog, exercise.name),
        )
        if (unlinkedIndex >= 0) {
            setError(`exercises.${unlinkedIndex}.name`, {
                type: "validate",
                message: "Selecione um exercício existente no catálogo.",
            })
            return
        }
        if (existing) editWorkout(existing.id, data)
        else addWorkout(data)
        navigate("/workouts")
    }

    return (
        <form
            onSubmit={handleSubmit(onSubmit)}
            className="flex h-full flex-col"
            noValidate
        >
            <PageHeader
                title={existing ? "Editar treino" : "Registrar treino"}
                description="Exercícios, séries, repetições e cargas"
            >
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPasteOpen(true)}
                >
                    <LuClipboardPaste className="mr-1.5 h-3.5 w-3.5" />
                    Colar texto
                </Button>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => navigate(-1)}
                >
                    <LuX className="mr-1.5 h-3.5 w-3.5" />
                    Cancelar
                </Button>
                <Button type="submit" size="sm" disabled={isSubmitting}>
                    <LuCheck className="mr-1.5 h-3.5 w-3.5" />
                    Salvar
                </Button>
            </PageHeader>

            <div className="flex-1 overflow-y-auto px-8 py-6">
                <div className="mx-auto max-w-3xl space-y-6">
                    <div className="space-y-4 rounded-xl border border-border/50 bg-card p-6">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="workout-name">
                                Nome do treino{" "}
                                <span className="text-destructive">*</span>
                            </Label>
                            <Input
                                id="workout-name"
                                placeholder="Ex: Treino A — Peito e tríceps"
                                aria-invalid={!!errors.name}
                                {...register("name")}
                            />
                            <FieldError message={errors.name?.message} />
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="workout-date">Data</Label>
                                <Input
                                    id="workout-date"
                                    type="date"
                                    aria-invalid={!!errors.performedAt}
                                    {...register("performedAt")}
                                />
                                <FieldError
                                    message={errors.performedAt?.message}
                                />
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="workout-duration">
                                    Duração (min)
                                </Label>
                                <Input
                                    id="workout-duration"
                                    type="number"
                                    inputMode="numeric"
                                    min={1}
                                    placeholder="Opcional"
                                    aria-invalid={!!errors.durationMinutes}
                                    {...register("durationMinutes", {
                                        setValueAs: optionalNumber,
                                    })}
                                />
                                <FieldError
                                    message={errors.durationMinutes?.message}
                                />
                            </div>
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="workout-notes">Observações</Label>
                            <Textarea
                                id="workout-notes"
                                placeholder="Como foi o treino? Disposição, dores, sono..."
                                rows={3}
                                className="resize-none"
                                {...register("notes")}
                            />
                        </div>
                    </div>

                    {exercises.fields.map((field, index) => (
                        <ExerciseFields
                            key={field.id}
                            index={index}
                            control={control}
                            register={register}
                            errors={errors}
                            canRemove={exercises.fields.length > 1}
                            onRemove={() => exercises.remove(index)}
                        />
                    ))}
                    <FieldError message={errors.exercises?.message} />
                    <FieldError message={errors.exercises?.root?.message} />

                    <Button
                        type="button"
                        variant="outline"
                        className="w-full"
                        onClick={() => exercises.append(EMPTY_EXERCISE)}
                    >
                        <LuPlus className="mr-2 h-4 w-4" />
                        Adicionar exercício
                    </Button>
                </div>
            </div>

            <PasteWorkoutDialog
                open={pasteOpen}
                onOpenChange={setPasteOpen}
                onApply={applyParsed}
            />
        </form>
    )
}
