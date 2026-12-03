"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import type { AppState, Collection } from "@/lib/domain";
import type { Mutation } from "@/lib/server/repo";
import type { TabKey } from "@/lib/sync/tabs";
import { derive, type Derived } from "./derive";
import { runtimeApi } from "@/lib/client/runtime-api";
import { attachIncomeLifeHubBridge, postIncomeSnapshot } from "@/lib/life-hub-bridge";

export type Route = { page: string; sub?: string; id?: string; module?: string };

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] === "idea") return { page: "idea", id: parts[1], module: parts[2] };
  if (parts[0] === "investment") return { page: "investment", id: parts[1], module: parts[2] };
  return { page: parts[0] || "overview", sub: parts[1] };
}

type SyncAction = "run" | "acceptMissing" | "setup";

type LabContextValue = {
  state: AppState | null;
  data: Derived;
  error: string | null;
  route: Route;
  /** The last non-workspace page, so the sidebar can keep it highlighted inside an idea. */
  section: string;
  go: (path: string) => void;
  /** Leave an idea workspace for the section the user came from (or `fallback`). */
  back: (fallback: string) => void;
  syncing: boolean;
  /** Saves still on their way to the server. */
  saving: boolean;
  syncNow: (action?: SyncAction, tabs?: TabKey[]) => Promise<void>;
  save: (m: Mutation) => Promise<{ id?: string } | null>;
  create: (collection: Collection, data: Record<string, unknown>) => Promise<string | null>;
  update: (collection: Collection, id: string, data: Record<string, unknown>) => Promise<boolean>;
  archive: (collection: Collection, id: string, label: string) => Promise<void>;
  addIdeaOpen: boolean;
  setAddIdeaOpen: (open: boolean) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
};

const LabContext = createContext<LabContextValue | null>(null);

export function useLab() {
  const value = useContext(LabContext);
  if (!value) throw new Error("useLab must be used inside <LabProvider>");
  return value;
}

export function LabProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [route, setRoute] = useState<Route>({ page: "overview" });
  const [syncing, setSyncing] = useState(false);
  const [addIdeaOpen, setAddIdeaOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const inFlight = useRef<Promise<void> | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const lastSync = useRef(0);
  // Bumped by every edit; a sync that started before an edit must not overwrite it.
  const editSeq = useRef(0);
  const pendingSaves = useRef(0);

  const lastOutside = useRef<string | null>(null);
  const [section, setSection] = useState("overview");

  useEffect(() => {
    const onHash = () => {
      const next = parseHash(window.location.hash);
      if (next.page !== "idea" && next.page !== "investment") {
        lastOutside.current = window.location.hash.replace(/^#\/?/, "") || "overview";
        setSection(next.page);
      }
      setRoute(next);
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const go = useCallback((path: string) => {
    const next = `#/${path.replace(/^#?\/?/, "")}`;
    if (window.location.hash !== next) window.location.hash = next;
    else setRoute(parseHash(next));
    window.scrollTo({ top: 0 });
  }, []);

  const back = useCallback((fallback: string) => go(lastOutside.current ?? fallback), [go]);

  const load = useCallback(async () => {
    try {
      const data = await runtimeApi.state<AppState>();
      setState(data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the lab.");
    }
  }, []);

  const syncNow = useCallback(async (action: SyncAction = "run", tabs?: TabKey[]) => {
    if (inFlight.current && action === "run") return inFlight.current;
    const startedAt = editSeq.current;
    const run = (async () => {
      setSyncing(true);
      try {
        const data = await runtimeApi.sync<{ state: AppState; result?: { ok: boolean; error?: string; fromSheet: number; toSheet: number }; setupLog?: string[] }>(action, tabs);
        if ((data as { timing?: unknown }).timing) console.debug("[ivl] sync", (data as { timing?: unknown }).timing);
        if (editSeq.current === startedAt && pendingSaves.current === 0) setState(data.state);
        else void load();
        if (action === "setup" && data.setupLog) toast.success("Sheet setup finished", { description: data.setupLog.slice(0, 3).join(" · ") });
        if (action === "acceptMissing") toast.success("Removed rows confirmed");
        if (action !== "run" && data.result && !data.result.ok && data.result.error) toast.error(data.result.error);
      } catch (e) {
        if (action !== "run") toast.error(e instanceof Error ? e.message : "Sync failed.");
      } finally {
        lastSync.current = Date.now();
        setSyncing(false);
        inFlight.current = null;
      }
    })();
    inFlight.current = run;
    return run;
  }, [load]);

  // Each save already writes its own Sheet rows, so the full reconcile can wait a while.
  const scheduleSync = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void syncNow(), 20_000);
  }, [syncNow]);
  // Saves run one at a time behind the screen; the screen updates right away.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const [saving, setSaving] = useState(false);
  const save = useCallback(async (m: Mutation) => {
    const seq = ++editSeq.current;
    const optimistic = m.op === "update" || m.op === "delete" || m.op === "restore";
    if (optimistic) setState(prev => (prev ? applyLocal(prev, m) : prev));
    // New records show at once with a placeholder id; the server copy replaces it.
    if (m.op === "create" && SITE_ONLY.has(m.collection)) setState(prev => {
      if (!prev) return prev;
      const list = prev[m.collection as keyof AppState];
      if (!Array.isArray(list)) return { ...prev, [m.collection]: [{ ...m.data, id: `pending-${seq}`, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), deletedAt: null }] };
      return { ...prev, [m.collection]: [...list, { ...m.data, id: `pending-${seq}`, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), deletedAt: null }] };
    });
    pendingSaves.current++;
    setSaving(true);
    const run = queue.current.catch(() => undefined).then(async () => {
      try {
        const data = await runtimeApi.mutate<{ id?: string; state: AppState; timing?: unknown }>(m);
        if (data.timing) console.debug("[ivl] mutate", data.timing);
        // A newer edit is already on screen; let its own response bring the server copy.
        if (editSeq.current === seq) setState(data.state);
        else if (m.op === "create" && data.id) {
          // Newer edits are on screen: swap just the placeholder for the real record.
          const real = (data.state[m.collection as keyof AppState] as unknown as Array<{ id: string }> | undefined)?.find(r => r.id === data.id);
          setState(prev => {
            const list = prev?.[m.collection as keyof AppState];
            if (!prev || !Array.isArray(list)) return prev;
            return { ...prev, [m.collection]: (list as Array<{ id: string }>).map(r => (r.id === `pending-${seq}` && real ? real : r)) };
          });
        }
        scheduleSync();
        return { id: data.id };
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not save.");
        if (optimistic) void load();
        return null;
      } finally {
        pendingSaves.current--;
        if (!pendingSaves.current) setSaving(false);
      }
    });
    queue.current = run;
    return optimistic ? { id: "id" in m ? m.id : undefined } : run;
  }, [scheduleSync, load]);
  const create = useCallback(async (collection: Collection, data: Record<string, unknown>) => {
    const result = await save({ op: "create", collection, data });
    return result?.id ?? null;
  }, [save]);

  const update = useCallback(async (collection: Collection, id: string, data: Record<string, unknown>) => {
    return Boolean(await save({ op: "update", collection, id, data }));
  }, [save]);

  const archive = useCallback(async (collection: Collection, id: string, label: string) => {
    const ok = await save({ op: "delete", collection, id });
    if (ok) {
      toast(`Archived “${label}”`, {
        action: { label: "Undo", onClick: () => void save({ op: "restore", collection, id }) },
      });
    }
  }, [save]);

  // Console hook for one-off data fixes (e.g. window.__ivl.save({op:"update",...})).
  useEffect(() => {
    (window as unknown as { __ivl?: unknown }).__ivl = { save, state };
  }, [save, state]);

  // Paint the saved state immediately. If it is stale, reconcile in the
  // background so an old browser session never remains hours behind Sheets.
  useEffect(() => {
    let alive = true;
    runtimeApi.state<AppState>()
      .then(data => {
        if (!alive) return;
        const savedAt = Date.parse(data.sync?.lastSuccessAt ?? "") || 0;
        lastSync.current = savedAt;
        setState(data);
        if (Date.now() - savedAt > 5 * 60_000) {
          window.setTimeout(() => {
            if (alive) void syncNow();
          }, 250);
        }
      })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : "Could not load the lab."); });
    return () => { alive = false; };
  }, [syncNow]);

  // Periodic reconciliation while the Lab is open, plus a catch-up when the window returns.
  useEffect(() => {
    // A sync request also initializes the database. Do not race it against the
    // initial state request on a brand-new deployment.
    if (!state) return;
    const idle = () => pendingSaves.current === 0;
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible" && idle() && Date.now() - lastSync.current > 4 * 60_000) void syncNow();
    }, 60_000);
    const onFocus = () => {
      if (idle() && Date.now() - lastSync.current > 2 * 60_000) void syncNow();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible" && idle() && Date.now() - lastSync.current > 2 * 60_000) void syncNow();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [state, syncNow]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable=true]");
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(open => !open);
      } else if (e.key === "/" && !typing) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Life Hub bridge — sprint/experiments complete via store mutations; stars in localStorage.
  const stateRef = useRef<AppState | null>(null);
  stateRef.current = state;
  const updateRef = useRef(update);
  updateRef.current = update;
  useEffect(() => attachIncomeLifeHubBridge({
    getState: () => stateRef.current,
    completeTodo: async todoId => {
      if (!stateRef.current?.labTasks?.some(t => t.id === todoId && !t.done)) return;
      await updateRef.current("labTasks", todoId, { done: true, doneAt: new Date().toISOString() });
    },
    completeTask: async (collection, itemId, taskId) => {
      const current = stateRef.current;
      const item = collection === "ideas"
        ? current?.ideas.find(i => i.id === itemId)
        : current?.investments.find(o => o.id === itemId);
      if (!item?.tasks?.some(t => t.id === taskId && !t.done)) return;
      const at = new Date().toISOString();
      await updateRef.current(collection, itemId, {
        tasks: item.tasks.map(t => (t.id === taskId ? { ...t, done: true, doneAt: at } : t)),
      });
    },
  }), []);
  useEffect(() => {
    if (state) postIncomeSnapshot(state);
  }, [state]);

  const data = useMemo(() => derive(state), [state]);

  const value = useMemo<LabContextValue>(() => ({
    state, data, error, route, section, go, back, syncing, saving, syncNow, save, create, update, archive,
    addIdeaOpen, setAddIdeaOpen, searchOpen, setSearchOpen,
  }), [state, data, error, route, section, go, back, syncing, saving, syncNow, save, create, update, archive, addIdeaOpen, searchOpen]);

  return <LabContext.Provider value={value}>{children}</LabContext.Provider>;
}

/** Site-only collections are simple enough to show before the server answers. */
const SITE_ONLY = new Set<string>(["marketingRoutes", "marketTrends", "forecasts", "labTasks"]);

/** Mirror of the Apps Script record change, so the screen updates before the server answers. */
function applyLocal(state: AppState, m: Mutation): AppState {
  if (!("collection" in m) || !("id" in m)) return state;
  const key = m.collection as keyof AppState;
  const list = state[key];
  if (!Array.isArray(list)) return state;
  const now = new Date().toISOString();
  const keepDeleted = m.collection === "ideas" || m.collection === "investments";
  let next = (list as Array<{ id: string }>).map(r => {
    if (r.id !== m.id) return r;
    if (m.op === "update") return { ...r, ...m.data, updatedAt: now };
    if (m.op === "delete") return { ...r, deletedAt: now, updatedAt: now };
    if (m.op === "restore") return { ...r, deletedAt: null, updatedAt: now };
    return r;
  });
  if (m.op === "delete" && !keepDeleted) next = next.filter(r => r.id !== m.id);
  return { ...state, [key]: next };
}

