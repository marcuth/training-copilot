import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom"

import { WellnessLogPage } from "./components/workout/wellness-log-page"
import { WorkoutFormPage } from "./components/workout/workout-form-page"
import { SidebarProvider, SidebarInset } from "./components/ui/sidebar"
import { DashboardPage } from "./components/workout/dashboard-page"
import { AiSettingsProvider } from "./contexts/ai-settings-context"
import { SettingsPage } from "./components/settings/settings-page"
import { PlanningPage } from "./components/workout/planning-page"
import { CatalogPage } from "./components/workout/catalog-page"
import { HistoryPage } from "./components/workout/history-page"
import { WorkoutsProvider } from "./contexts/workouts-context"
import { AppSidebar } from "./components/layout/app-sidebar"
import { CatalogProvider } from "./contexts/catalog-context"
import { CopilotProvider } from "./contexts/copilot-context"
import { TooltipProvider } from "./components/ui/tooltip"
import { ThemeProvider } from "./contexts/theme-context"
import "./App.css"

function App() {
    return (
        <ThemeProvider>
            <AiSettingsProvider>
                <WorkoutsProvider>
                    <CatalogProvider>
                        <TooltipProvider>
                            <BrowserRouter>
                                <CopilotProvider>
                                    <SidebarProvider>
                                        <AppSidebar />
                                        <SidebarInset className="min-h-screen overflow-hidden">
                                            <Routes>
                                                <Route
                                                    path="/"
                                                    element={<DashboardPage />}
                                                />
                                                <Route
                                                    path="/workouts"
                                                    element={<HistoryPage />}
                                                />
                                                <Route
                                                    path="/workouts/new"
                                                    element={
                                                        <WorkoutFormPage />
                                                    }
                                                />
                                                <Route
                                                    path="/workouts/:workoutId/edit"
                                                    element={
                                                        <WorkoutFormPage />
                                                    }
                                                />
                                                <Route
                                                    path="/catalog"
                                                    element={<CatalogPage />}
                                                />
                                                <Route
                                                    path="/planning"
                                                    element={<PlanningPage />}
                                                />
                                                <Route
                                                    path="/diary"
                                                    element={
                                                        <WellnessLogPage />
                                                    }
                                                />
                                                <Route
                                                    path="/settings"
                                                    element={<SettingsPage />}
                                                />
                                                <Route
                                                    path="*"
                                                    element={
                                                        <Navigate
                                                            to="/"
                                                            replace
                                                        />
                                                    }
                                                />
                                            </Routes>
                                        </SidebarInset>
                                    </SidebarProvider>
                                </CopilotProvider>
                            </BrowserRouter>
                        </TooltipProvider>
                    </CatalogProvider>
                </WorkoutsProvider>
            </AiSettingsProvider>
        </ThemeProvider>
    )
}

export default App
