import {
    createContext,
    useContext,
    useState,
    useEffect,
    useCallback,
    type ReactNode,
} from "react"

import {
    createWorkout,
    deleteWorkout,
    getWorkouts,
    updateWorkout,
} from "../lib/db/database-client"
import { onExternalChange } from "../lib/db/external-changes"
import type { WorkoutInput } from "../schemas/workout"
import type { Workout } from "../types"

interface WorkoutsContextValue {
    /** Do treino mais recente para o mais antigo */
    workouts: Workout[]
    addWorkout: (input: WorkoutInput) => Workout
    editWorkout: (id: string, input: WorkoutInput) => Workout | null
    removeWorkout: (id: string) => void
    /** Relê os treinos do banco (ex.: depois de mudar o catálogo) */
    refreshWorkouts: () => void
}

const WorkoutsContext = createContext<WorkoutsContextValue | null>(null)

function loadWorkouts(): Workout[] {
    return getWorkouts().sort(
        (a, b) =>
            b.performedAt.localeCompare(a.performedAt) ||
            b.createdAt.localeCompare(a.createdAt),
    )
}

export function WorkoutsProvider({ children }: { children: ReactNode }) {
    const [workouts, setWorkouts] = useState<Workout[]>(() => loadWorkouts())

    const refresh = useCallback(() => setWorkouts(loadWorkouts()), [])

    // Acompanha o que o servidor MCP grava com o app aberto
    useEffect(() => onExternalChange(refresh), [refresh])

    const addWorkout = useCallback(
        (input: WorkoutInput): Workout => {
            const workout = createWorkout(input)
            refresh()
            return workout
        },
        [refresh],
    )

    const editWorkout = useCallback(
        (id: string, input: WorkoutInput): Workout | null => {
            const workout = updateWorkout(id, input)
            refresh()
            return workout
        },
        [refresh],
    )

    const removeWorkout = useCallback(
        (id: string): void => {
            deleteWorkout(id)
            refresh()
        },
        [refresh],
    )

    return (
        <WorkoutsContext.Provider
            value={{
                workouts,
                addWorkout,
                editWorkout,
                removeWorkout,
                refreshWorkouts: refresh,
            }}
        >
            {children}
        </WorkoutsContext.Provider>
    )
}

export function useWorkouts(): WorkoutsContextValue {
    const ctx = useContext(WorkoutsContext)
    if (!ctx)
        throw new Error("useWorkouts must be used within WorkoutsProvider")
    return ctx
}
