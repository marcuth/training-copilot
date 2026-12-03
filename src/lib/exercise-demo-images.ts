import { normalizeName } from "./workouts"

const EXERCISES_WITH_DEMOS = new Set([
    "supino-reto",
    "supino-inclinado",
    "crucifixo",
    "peck-deck",
    "flexao-de-braco",
    "puxada-frontal",
    "remada-curvada",
    "remada-maquina",
    "remada-baixa",
    "barra-fixa",
    "desenvolvimento",
    "elevacao-lateral",
    "elevacao-frontal",
    "rosca-direta",
    "rosca-alternada",
    "rosca-martelo",
    "triceps",
    "triceps-corda",
    "triceps-testa",
    "triceps-frances",
    "mergulho",
    "rosca-punho",
    "agachamento",
    "leg-press",
    "cadeira-extensora",
    "mesa-flexora",
    "stiff",
    "afundo",
    "cadeira-adutora",
    "cadeira-abdutora",
    "elevacao-pelvica",
    "panturrilha-em-pe",
    "panturrilha-sentado",
    "prancha",
    "abdominal",
    "esteira",
    "bicicleta",
])

function exerciseSlug(name: string): string {
    return normalizeName(name)
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
}

export interface ExerciseDemoImages {
    start: string
    end: string
}

export function getExerciseDemoImages(
    name: string,
): ExerciseDemoImages | undefined {
    const slug = exerciseSlug(name)
    if (!EXERCISES_WITH_DEMOS.has(slug)) return undefined
    return {
        start: `/exercises/${slug}-inicio.jpg`,
        end: `/exercises/${slug}-fim.jpg`,
    }
}
