import {
    LuLayoutDashboard,
    LuDumbbell,
    LuLibrary,
    LuHistory,
    LuSettings,
    LuPlus,
    LuBot,
    LuCalendarDays,
    LuClipboardList,
} from "react-icons/lu"
import { useNavigate, useLocation } from "react-router-dom"

import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupContent,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarSeparator,
} from "../ui/sidebar"
import { useWorkouts } from "../../contexts/workouts-context"
import { useCopilot } from "../../contexts/copilot-context"
import { Button } from "../ui/button"

export function AppSidebar() {
    const navigate = useNavigate()
    const location = useLocation()
    const { workouts } = useWorkouts()
    const { setOpen } = useCopilot()

    const isActive = (path: string): boolean =>
        path === "/"
            ? location.pathname === "/"
            : location.pathname.startsWith(path)

    return (
        <Sidebar className="border-r border-border/50" collapsible="icon">
            <SidebarHeader className="p-4">
                <div className="flex items-center gap-3">
                    <img
                        src="/logo.svg"
                        alt="Training Copilot"
                        className="h-8 w-8 shrink-0"
                    />
                    <div className="flex flex-col">
                        <span className="font-heading text-sm font-bold leading-tight">
                            Training Copilot
                        </span>
                        <span className="text-xs text-muted-foreground">
                            v0.2.0
                        </span>
                    </div>
                </div>
            </SidebarHeader>

            <SidebarSeparator />

            <SidebarContent>
                <SidebarGroup>
                    <SidebarGroupLabel className="flex items-center justify-between">
                        <span>Treinos</span>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-5 w-5"
                            aria-label="Novo treino"
                            onClick={() => navigate("/workouts/new")}
                        >
                            <LuPlus className="h-3.5 w-3.5" />
                        </Button>
                    </SidebarGroupLabel>
                    <SidebarGroupContent>
                        <SidebarMenu>
                            <SidebarMenuItem>
                                <SidebarMenuButton
                                    isActive={isActive("/")}
                                    onClick={() => navigate("/")}
                                    tooltip="Visão Geral"
                                    className="text-sm"
                                >
                                    <LuLayoutDashboard className="h-4 w-4" />
                                    <span>Visão Geral</span>
                                </SidebarMenuButton>
                            </SidebarMenuItem>
                            <SidebarMenuItem>
                                <SidebarMenuButton
                                    isActive={
                                        isActive("/workouts") &&
                                        !location.pathname.startsWith(
                                            "/workouts/new",
                                        )
                                    }
                                    onClick={() => navigate("/workouts")}
                                    tooltip="Histórico"
                                    className="text-sm"
                                >
                                    <LuHistory className="h-4 w-4" />
                                    <span>Histórico</span>
                                    <span className="ml-auto text-[10px] font-normal text-muted-foreground tabular-nums">
                                        {workouts.length}
                                    </span>
                                </SidebarMenuButton>
                            </SidebarMenuItem>
                            <SidebarMenuItem>
                                <SidebarMenuButton
                                    isActive={isActive("/catalog")}
                                    onClick={() => navigate("/catalog")}
                                    tooltip="Catálogo"
                                    className="text-sm"
                                >
                                    <LuLibrary className="h-4 w-4" />
                                    <span>Catálogo</span>
                                </SidebarMenuButton>
                            </SidebarMenuItem>
                            <SidebarMenuItem>
                                <SidebarMenuButton
                                    isActive={isActive("/planning")}
                                    onClick={() => navigate("/planning")}
                                    tooltip="Planejamento"
                                    className="text-sm"
                                >
                                    <LuCalendarDays className="h-4 w-4" />
                                    <span>Planejamento</span>
                                </SidebarMenuButton>
                            </SidebarMenuItem>
                            <SidebarMenuItem>
                                <SidebarMenuButton
                                    isActive={isActive("/diary")}
                                    onClick={() => navigate("/diary")}
                                    tooltip="Diário"
                                    className="text-sm"
                                >
                                    <LuClipboardList className="h-4 w-4" />
                                    <span>Diário</span>
                                </SidebarMenuButton>
                            </SidebarMenuItem>
                            <SidebarMenuItem>
                                <SidebarMenuButton
                                    isActive={isActive("/workouts/new")}
                                    onClick={() => navigate("/workouts/new")}
                                    tooltip="Registrar treino"
                                    className="text-sm"
                                >
                                    <LuDumbbell className="h-4 w-4" />
                                    <span>Registrar treino</span>
                                </SidebarMenuButton>
                            </SidebarMenuItem>
                        </SidebarMenu>
                    </SidebarGroupContent>
                </SidebarGroup>

                <SidebarGroup>
                    <SidebarGroupLabel>Assistente</SidebarGroupLabel>
                    <SidebarGroupContent>
                        <SidebarMenu>
                            <SidebarMenuItem>
                                <SidebarMenuButton
                                    onClick={() => setOpen(true)}
                                    tooltip="Copilot"
                                    className="text-sm"
                                >
                                    <LuBot className="h-4 w-4" />
                                    <span>Copilot</span>
                                </SidebarMenuButton>
                            </SidebarMenuItem>
                        </SidebarMenu>
                    </SidebarGroupContent>
                </SidebarGroup>
            </SidebarContent>

            <SidebarFooter className="p-2">
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton
                            isActive={isActive("/settings")}
                            onClick={() => navigate("/settings")}
                        >
                            <LuSettings className="h-4 w-4" />
                            <span>Configurações</span>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarFooter>
        </Sidebar>
    )
}
