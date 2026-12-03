import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"
import { LuLibrary } from "react-icons/lu"
import { useEffect } from "react"

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "../ui/dialog"
import {
    MUSCLE_GROUPS,
    catalogExerciseSchema,
    type CatalogExerciseInput,
} from "../../schemas/catalog"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "../ui/select"
import { useCatalog } from "../../contexts/catalog-context"
import type { CatalogExercise } from "../../types"
import { Textarea } from "../ui/textarea"
import { Button } from "../ui/button"
import { Input } from "../ui/input"
import { Label } from "../ui/label"

interface CatalogExerciseDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Exercício a editar; sem ele, cria um novo */
    exercise?: CatalogExercise | null
}

const EMPTY = {
    name: "",
    muscleGroup: undefined,
    equipment: "",
    notes: "",
} as unknown as CatalogExerciseInput

export function CatalogExerciseDialog({
    open,
    onOpenChange,
    exercise,
}: CatalogExerciseDialogProps) {
    const { addExercise, editExercise } = useCatalog()
    const {
        register,
        control,
        handleSubmit,
        reset,
        setError,
        formState: { errors },
    } = useForm<CatalogExerciseInput>({
        resolver: zodResolver(catalogExerciseSchema),
        defaultValues: EMPTY,
    })

    useEffect(() => {
        if (!open) return
        reset(
            exercise
                ? {
                      name: exercise.name,
                      muscleGroup:
                          exercise.muscleGroup as CatalogExerciseInput["muscleGroup"],
                      equipment: exercise.equipment ?? "",
                      notes: exercise.notes ?? "",
                  }
                : EMPTY,
        )
    }, [open, exercise, reset])

    const onSubmit = (data: CatalogExerciseInput): void => {
        try {
            if (exercise) editExercise(exercise.id, data)
            else addExercise(data)
            onOpenChange(false)
        } catch (error) {
            setError("name", {
                message:
                    error instanceof Error
                        ? error.message
                        : "Erro desconhecido",
            })
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[460px]">
                <form
                    onSubmit={handleSubmit(onSubmit)}
                    className="flex flex-col gap-4"
                    noValidate
                >
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <LuLibrary className="h-5 w-5 text-primary" />
                            {exercise ? "Editar exercício" : "Novo exercício"}
                        </DialogTitle>
                        <DialogDescription>
                            Os treinos com exercícios de mesmo nome são ligados
                            automaticamente a ele.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="catalog-name">
                            Nome <span className="text-destructive">*</span>
                        </Label>
                        <Input
                            id="catalog-name"
                            placeholder="Ex: Supino reto"
                            aria-invalid={!!errors.name}
                            autoFocus
                            {...register("name")}
                        />
                        {errors.name && (
                            <p className="text-xs text-destructive">
                                {errors.name.message}
                            </p>
                        )}
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="catalog-group">
                                Grupo muscular{" "}
                                <span className="text-destructive">*</span>
                            </Label>
                            <Controller
                                control={control}
                                name="muscleGroup"
                                render={({ field }) => (
                                    <Select
                                        value={field.value ?? ""}
                                        onValueChange={field.onChange}
                                    >
                                        <SelectTrigger
                                            id="catalog-group"
                                            className="w-full"
                                            aria-invalid={!!errors.muscleGroup}
                                        >
                                            <SelectValue placeholder="Selecionar..." />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {MUSCLE_GROUPS.map((group) => (
                                                <SelectItem
                                                    key={group}
                                                    value={group}
                                                >
                                                    {group}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                )}
                            />
                            {errors.muscleGroup && (
                                <p className="text-xs text-destructive">
                                    {errors.muscleGroup.message}
                                </p>
                            )}
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="catalog-equipment">
                                Equipamento
                            </Label>
                            <Input
                                id="catalog-equipment"
                                placeholder="Ex: Máquina, halteres"
                                {...register("equipment")}
                            />
                        </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="catalog-notes">Observações</Label>
                        <Textarea
                            id="catalog-notes"
                            placeholder="Execução, ajustes do banco, cuidados..."
                            rows={3}
                            className="resize-none"
                            {...register("notes")}
                        />
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                        >
                            Cancelar
                        </Button>
                        <Button type="submit">Salvar</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
