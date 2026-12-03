import { findCatalogExercise, normalizeName } from "./workouts"
import type { CatalogExercise, Workout } from "../types"
import type { MuscleGroup } from "../schemas/catalog"

export { findCatalogExercise }

// Catálogo de exercícios. Não depende do Tauri: o servidor MCP usa o mesmo código.

/** Chave de comparação: sem acento, sem maiúsculas e sem espaços sobrando. */
export function catalogKey(name: string): string {
    return normalizeName(name).replace(/\s+/g, " ")
}

export interface RelinkChange {
    exerciseId: string
    catalogId: string | null
}

/** Exercícios de treino cujo vínculo com o catálogo mudou (por nome, após criar, renomear ou apagar). */
export function relinkChanges(
    workouts: Workout[],
    catalog: CatalogExercise[],
): RelinkChange[] {
    const changes: RelinkChange[] = []
    for (const workout of workouts) {
        for (const exercise of workout.exercises) {
            const wanted = findCatalogExercise(catalog, exercise.name)?.id
            if (wanted !== exercise.catalogId) {
                changes.push({
                    exerciseId: exercise.id,
                    catalogId: wanted ?? null,
                })
            }
        }
    }
    return changes
}

/** Exercícios mais comuns, criados na primeira abertura do app. */
const DEFAULTS: Record<MuscleGroup, string[]> = {
    Peito: [
        "Supino reto",
        "Supino inclinado",
        "Crucifixo",
        "Peck deck",
        "Flexão de braço",
    ],
    Costas: [
        "Puxada frontal",
        "Remada curvada",
        "Remada máquina",
        "Remada baixa",
        "Barra fixa",
    ],
    Ombros: ["Desenvolvimento", "Elevação lateral", "Elevação frontal"],
    Bíceps: ["Rosca direta", "Rosca alternada", "Rosca martelo"],
    Tríceps: [
        "Tríceps",
        "Tríceps corda",
        "Tríceps testa",
        "Tríceps francês",
        "Mergulho",
    ],
    Antebraço: ["Rosca punho"],
    Pernas: [
        "Agachamento",
        "Leg press",
        "Cadeira extensora",
        "Mesa flexora",
        "Stiff",
        "Afundo",
        "Cadeira adutora",
        "Cadeira abdutora",
    ],
    Glúteos: ["Elevação pélvica"],
    Panturrilha: ["Panturrilha em pé", "Panturrilha sentado"],
    Abdômen: ["Prancha", "Abdominal"],
    "Corpo todo": [],
    Cardio: ["Esteira", "Bicicleta"],
}

export const DEFAULT_CATALOG: { name: string; muscleGroup: MuscleGroup }[] =
    Object.entries(DEFAULTS).flatMap(([group, names]) =>
        names.map((name) => ({ name, muscleGroup: group as MuscleGroup })),
    )

export function defaultCatalogId(name: string): string {
    return `seed-${catalogKey(name).replace(/[^a-z0-9]+/g, "-")}`
}
