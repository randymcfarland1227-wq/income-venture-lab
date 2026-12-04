"use client";

import { useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import {
  Archive, BarChart3, BriefcaseBusiness, FlaskConical, Gauge, Lightbulb, Loader2, PieChart, Plus,
  Moon, RefreshCw, Search, Shapes, Sun, Megaphone, Telescope, LineChart, PanelLeftClose, PanelLeftOpen,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarHeader, SidebarInset, SidebarMenu,
  SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar,
} from "@/components/ui/sidebar";
import { relativeTime, type SyncHealth } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { PageTasks } from "./lab-tasks";
import { useLab } from "./store";

export const NAV = [
  { path: "overview", label: "Overview", short: "Overview", icon: Gauge },
  { path: "opportunities", label: "Opportunities", short: "Opps", icon: Shapes },
  { path: "businesses", label: "Ventures", short: "Ventures", icon: BriefcaseBusiness },
  { path: "marketing", label: "Marketing", short: "Market", icon: Megaphone, sub: true },
  { path: "market-research", label: "Market Research", short: "Research", icon: Telescope, sub: true },
  { path: "forecasts", label: "Forecasts", short: "Forecast", icon: LineChart, sub: true },
  { path: "ideas", label: "Ideas & Inventions", short: "Ideas", icon: Lightbulb },
  { path: "investing", label: "Investing & Assets", short: "Invest", icon: PieChart },
  { path: "experiments", label: "Research & Experiments", short: "Tests", icon: FlaskConical },
  { path: "financials", label: "Income & Financials", short: "Income", icon: BarChart3 },
] as const;

export const HEALTH_LABEL: Record<SyncHealth, string> = {
  synced: "Synced",
  syncing: "Syncing",
  issue: "Sync Issue",
  conflict: "Conflict",
  needs_authorization: "Needs Google Access",
  not_configured: "Sheets Not Connected",
};

export function useSyncHealth(): SyncHealth {
  const { state, syncing, saving } = useLab();
  if (saving && state?.sync.health !== "needs_authorization") return "syncing";
  if (syncing && state?.sync.configured && state.sync.health !== "needs_authorization") return "syncing";
  return state?.sync.health ?? "syncing";
}

const SIDEBAR_KEY = "lab:sidebar-open";

export function Shell({ children }: { children: ReactNode }) {
  // Collapsed or open is remembered per browser.
  const [open, setOpen] = useState(true);
  useEffect(() => {
    try { if (localStorage.getItem(SIDEBAR_KEY) === "0") setOpen(false); } catch { /* storage blocked */ }
  }, []);
  const change = (next: boolean) => {
    setOpen(next);
    try { localStorage.setItem(SIDEBAR_KEY, next ? "1" : "0"); } catch { /* storage blocked */ }
  };
  return (
    <SidebarProvider open={open} onOpenChange={change} style={{ "--sidebar-width-icon": "4.75rem" } as CSSProperties}>
      <LabSidebar />
      <SidebarInset className="min-w-0 bg-background">
        <Header />
        <main className="lab-main"><PageTasks />{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}

function LabSidebar() {
  const { route, section, go, state } = useLab();
  const { setOpenMobile, isMobile, state: sidebarState, toggleSidebar } = useSidebar();
  const collapsed = sidebarState === "collapsed" && !isMobile;
  // Keep the originating section highlighted while an idea workspace is open.
  const legacy: Record<string, string> = { "short-term": "opportunities", "long-term": "opportunities", passive: "opportunities", ventures: "businesses", discovery: "experiments" };
  const current = route.page === "idea" || route.page === "investment" ? section : route.page;
  const active = legacy[current] ?? current;

  const navigate = (path: string) => {
    go(path);
    if (isMobile) setOpenMobile(false);
  };

  return (
    <Sidebar collapsible="icon" className="border-r-0">
      <SidebarHeader className={cn("pb-4 pt-6", collapsed ? "items-center px-2" : "px-5")}>
        <button type="button" onClick={() => navigate("overview")} className="brand">
          <span className="brand-mark" aria-hidden>IV</span>
          <span className={cn("text-left", collapsed && "hidden")}>
            <span className="brand-name">Income &amp; Venture</span>
            <span className="brand-sub">Lab</span>
          </span>
        </button>
      </SidebarHeader>
      <SidebarContent className={collapsed ? "px-2" : "px-3"}>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {NAV.map(({ path, label, short, icon: Icon, ...rest }) => (
                <SidebarMenuItem key={path} className={"sub" in rest && !collapsed ? "nav-sub" : undefined}>
                  {collapsed ? (
                    <button type="button" className={cn("nav-rail", active === path && "is-active")} onClick={() => navigate(path)} title={label} aria-current={active === path ? "page" : undefined}>
                      <span className="nav-rail-dot"><Icon className="size-4" /></span>
                      <span className="nav-rail-label">{short}</span>
                    </button>
                  ) : <SidebarMenuButton isActive={active === path} onClick={() => navigate(path)} className="nav-button" tooltip={label}>
                    <Icon className="size-4" />
                    <span>{label}</span>
                  </SidebarMenuButton>}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className={cn("gap-2", collapsed ? "p-2" : "p-4")}>
        {!collapsed && <SyncCard onNavigate={navigate} />}
        {!isMobile && (
          <button type="button" className="sidebar-link collapse-toggle" onClick={toggleSidebar}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            {collapsed ? <PanelLeftOpen className="size-4" /> : <><PanelLeftClose className="size-3.5" /> Collapse sidebar</>}
          </button>
        )}
        {!collapsed && Boolean(state?.ideas.some(i => i.deletedAt)) && (
          <button type="button" className="sidebar-link" onClick={() => navigate("archive")}>
            <Archive className="size-3.5" /> Archived Ideas
          </button>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}

function SyncCard({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { state, syncNow, syncing } = useLab();
  const health = useSyncHealth();
  const sync = state?.sync;
  const detail = !sync ? "Loading…"
    : health === "not_configured" ? "Add the sync URL to .dev.vars"
    : health === "needs_authorization" ? "Run setup once in Apps Script"
    : health === "conflict" ? `${sync.openConflicts} value${sync.openConflicts === 1 ? "" : "s"} need a decision`
    : health === "issue" ? sync.lastError ?? "See Sync Activity"
    : `2 workbooks · ${sync.lastSuccessAt ? `synced ${relativeTime(sync.lastSuccessAt)}` : "first sync pending"}`;

  return (
    <div className="sync-card">
      <button type="button" className="sync-card-main" onClick={() => onNavigate("sync")}>
        <span className="flex items-center gap-2 text-xs font-semibold">
          <SyncDot health={health} /> {HEALTH_LABEL[health]}
        </span>
        <span className="sync-card-detail">{detail}</span>
      </button>
      <button type="button" className="sync-card-action" onClick={() => void syncNow()} disabled={syncing || !sync?.configured}
        aria-label="Sync now" title="Sync now">
        <RefreshCw className={cn("size-3.5", syncing && "animate-spin")} />
      </button>
    </div>
  );
}

export function SyncDot({ health }: { health: SyncHealth }) {
  if (health === "syncing") return <Loader2 className="size-3 animate-spin" aria-hidden />;
  return <span className={cn("sync-dot", `sync-${health}`)} aria-hidden />;
}

function Header() {
  const { setAddIdeaOpen, setSearchOpen, go, state } = useLab();
  const { setTheme } = useTheme();
  const health = useSyncHealth();
  const shortcut = useSyncExternalStore(
    () => () => undefined,
    () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K"),
    () => "⌘K",
  );

  return (
    <header className="lab-header">
      <SidebarTrigger />
      <button type="button" className="search-trigger" onClick={() => setSearchOpen(true)}>
        <Search className="size-4 shrink-0" />
        <span className="truncate">Search ideas, research, competitors…</span>
        <kbd className="search-kbd">{shortcut}</kbd>
      </button>
      <Button variant="outline" size="icon" className="theme-toggle rounded-full" onClick={() => {
        setTheme(document.documentElement.classList.contains("dark") ? "light" : "dark");
      }} aria-label="Toggle dark mode" title="Toggle dark mode">
        <Sun className="theme-light-icon" />
        <Moon className="theme-dark-icon" />
      </Button>
      <button type="button" className={cn("sync-pill", `sync-pill-${health}`)} onClick={() => go("sync")}
        title={state?.sync.lastError ?? undefined}>
        <SyncDot health={health} />
        <span className="hidden lg:inline">{HEALTH_LABEL[health]}</span>
      </button>
      <Button onClick={() => setAddIdeaOpen(true)} className="add-idea-button">
        <Plus />
        <span className="hidden sm:inline">Add Idea</span>
      </Button>
    </header>
  );
}
