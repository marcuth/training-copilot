import {
    createContext,
    useContext,
    useState,
    useEffect,
    useCallback,
    type ReactNode,
} from "react"

import {
    createCatalogExercise,
    deleteCatalogExercise,
    getCatalog,
    updateCatalogExercise,
} from "../lib/db/database-client"
import type { CatalogExerciseInput } from "../schemas/catalog"
import { onExternalChange } from "../lib/db/external-changes"
import { useWorkouts } from "./workouts-context"
import type { CatalogExercise } from "../types"

interface CatalogContextValue {
    /** Em ordem alfabética */
    catalog: CatalogExercise[]
    addExercise: (input: CatalogExerciseInput) => CatalogExercise
    editExercise: (
        id: string,
        input: CatalogExerciseInput,
    ) => CatalogExercise | null
    removeExercise: (id: string) => void
}

const CatalogContext = createContext<CatalogContextValue | null>(null)

function loadCatalog(): CatalogExercise[] {
    return getCatalog().sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
}

export function CatalogProvider({ children }: { children: ReactNode }) {
    const { refreshWorkouts } = useWorkouts()
    const [catalog, setCatalog] = useState<CatalogExercise[]>(() =>
        loadCatalog(),
    )

    // Mudar o catálogo muda os vínculos dos treinos, então os dois são relidos
    const refresh = useCallback(() => {
        setCatalog(loadCatalog())
        refreshWorkouts()
    }, [refreshWorkouts])

    // Acompanha o que o servidor MCP grava com o app aberto
    useEffect(() => onExternalChange(refresh), [refresh])

    const addExercise = useCallback(
        (input: CatalogExerciseInput): CatalogExercise => {
            const exercise = createCatalogExercise(input)
            refresh()
            return exercise
        },
        [refresh],
    )

    const editExercise = useCallback(
        (id: string, input: CatalogExerciseInput): CatalogExercise | null => {
            const exercise = updateCatalogExercise(id, input)
            refresh()
            return exercise
        },
        [refresh],
    )

    const removeExercise = useCallback(
        (id: string): void => {
            deleteCatalogExercise(id)
            refresh()
        },
        [refresh],
    )

    return (
        <CatalogContext.Provider
            value={{ catalog, addExercise, editExercise, removeExercise }}
        >
            {children}
        </CatalogContext.Provider>
    )
}

export function useCatalog(): CatalogContextValue {
    const ctx = useContext(CatalogContext)
    if (!ctx) throw new Error("useCatalog must be used within CatalogProvider")
    return ctx
}
