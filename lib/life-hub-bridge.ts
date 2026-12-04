/** Life Hub postMessage bridge — source id `income`. See frontier LIFE_HUB.md. */

import { lifeHubKey, listIdeas, pushRows, type VentureRow } from "./venture-lists";
import type { AppState, LabTask } from "@/lib/domain";

/** Allowed Life Hub parent origins (GitHub Pages primary + legacy Worker). */
export const LIFE_HUB_ORIGINS = [
  "https://randymcfarland1227-wq.github.io",
  "https://frontier-work-room.randymcfarland1227.workers.dev",
] as const;
export const LIFE_HUB_ORIGIN = LIFE_HUB_ORIGINS[0];
export const INCOME_SOURCE = "income" as const;
const ORIGIN_URL = "https://randymcfarland1227-wq.github.io/income-venture-lab/";

export function isLifeHubOrigin(origin: string) {
  return (LIFE_HUB_ORIGINS as readonly string[]).includes(origin);
}
const STAR_KEY = "income-lab.lifeHubStars";

export type LifeHubFeatured = {
  id: string;
  title: string;
  detail: string;
  meta: string;
  originUrl?: string;
  completable?: boolean;
  tag?: string;
};

export type LifeHubTask = {
  id: string;
  title: string;
  detail?: string;
  status?: string;
  due?: string;
  starred?: boolean;
  originUrl?: string;
  completedAt?: string;
  tag?: string;
  /** Life Hub keeps it on this shelf, off the open count ('reminder' = an Overview reminder) */
  shelf?: string;
};

export type LifeHubSnapshot = {
  source: typeof INCOME_SOURCE;
  metrics: Record<string, number>;
  featured: LifeHubFeatured[];
  tasks: LifeHubTask[];
  refreshedAt: string;
  /** Life Hub "Active Pursuits": ideas marked active or with status Active / Building */
  shelves?: Array<{ id: string; label: string; items: LifeHubTask[] }>;
};

type StarStore = Record<string, boolean>;

function readStars(): StarStore {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(STAR_KEY) || "{}") as StarStore;
  } catch {
    return {};
  }
}

function writeStars(stars: StarStore) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STAR_KEY, JSON.stringify(stars));
}

export function isIncomeStarred(id: string) {
  return Boolean(readStars()[id]);
}

export function setIncomeStarred(id: string, starred: boolean) {
  const stars = readStars();
  if (starred) stars[id] = true;
  else delete stars[id];
  writeStars(stars);
}

type TrackCollection = "ideas" | "investments";
type TrackItem = { id: string; name: string; active: boolean; tasks: LabTask[]; collection: TrackCollection; deleted: boolean };

/** Businesses, opportunities, ideas & inventions (ideas) plus investments — each with its own task list. */
function trackItems(state: AppState): TrackItem[] {
  return [
    ...state.ideas.map(i => ({
      id: i.id, name: i.title || "Untitled", active: Boolean(i.active), tasks: i.tasks ?? [],
      collection: "ideas" as const, deleted: Boolean(i.deletedAt),
    })),
    ...state.investments.map(o => ({
      id: o.id, name: o.name || "Investment", active: Boolean(o.active), tasks: o.tasks ?? [],
      collection: "investments" as const, deleted: Boolean(o.deletedAt),
    })),
  ].filter(item => !item.deleted);
}

/** Life Hub id for one task on one item: task:<collection>:<itemId>:<taskId> */
const taskHubId = (item: TrackItem, taskId: string) => `task:${item.collection}:${item.id}:${taskId}`;

function parseTaskHubId(id: string): { collection: TrackCollection; itemId: string; taskId: string } | null {
  const m = id.match(/^task:(ideas|investments):([^:]+):(.+)$/);
  return m ? { collection: m[1] as TrackCollection, itemId: m[2], taskId: m[3] } : null;
}

/** Short item name shown as the tag in front of each task on Life Hub. */
function tagFor(name: string) {
  return name.length > 22 ? `${name.slice(0, 21).trimEnd()}…` : name;
}

const DONE_WINDOW_DAYS = 7;

export function buildIncomeSnapshot(state: AppState): LifeHubSnapshot {
  const stars = readStars();
  const items = trackItems(state);
  const active = items.filter(i => i.active);
  const cutoff = Date.now() - DONE_WINDOW_DAYS * 86400000;

  const tasks: LifeHubTask[] = [];
  const featured: LifeHubFeatured[] = [];
  // Ideas whose tasks moved into shared lists: those tasks live in the pursuit's Life Hub project now.
  const listed = listIdeas();
  for (const item of active) {
    if (item.collection === "ideas" && listed.has(item.id)) continue;
    const url = `${ORIGIN_URL}#/${item.collection === "investments" ? "investment" : "idea"}/${encodeURIComponent(item.id)}`;
    for (const t of item.tasks) {
      const id = taskHubId(item, t.id);
      if (t.done) {
        // Recently finished in the lab — Life Hub records each once as a completion.
        const at = t.doneAt ? Date.parse(t.doneAt) : NaN;
        if (Number.isFinite(at) && at >= cutoff) {
          tasks.push({ id, title: t.text, detail: item.name, status: "done", completedAt: t.doneAt ?? undefined, originUrl: url, tag: tagFor(item.name) });
        }
        continue;
      }
      const starred = Boolean(stars[id]);
      tasks.push({ id, title: t.text, detail: item.name, status: "open", starred, originUrl: url, tag: tagFor(item.name) });
      if (starred) {
        featured.push({ id, title: t.text, detail: item.name, meta: item.collection === "investments" ? "Investment" : "Venture", originUrl: url, completable: true, tag: tagFor(item.name) });
      }
    }
  }

  // Overview to-dos (site-only `labTasks`) count as Venture Lab tasks on Life Hub too.
  for (const t of state.labTasks ?? []) {
    if (t.deletedAt) continue;
    const id = `todo:${t.id}`;
    const idea = t.linkIdeaId ? state.ideas.find(i => i.id === t.linkIdeaId) : undefined;
    const detail = idea?.title || "Venture Lab to-do";
    const url = idea ? `${ORIGIN_URL}#/idea/${encodeURIComponent(idea.id)}` : ORIGIN_URL;
    if (t.done) {
      const at = t.doneAt ? Date.parse(t.doneAt) : NaN;
      if (Number.isFinite(at) && at >= cutoff) tasks.push({ id, title: t.text, detail, status: "done", completedAt: t.doneAt ?? undefined, originUrl: url, tag: "To do" });
      continue;
    }
    // A reminder isn't a task: Life Hub lists it on a Reminders shelf, off the count.
    if (t.reminder) { tasks.push({ id, title: t.text, detail, status: "open", originUrl: url, tag: "Reminder", shelf: "reminder" }); continue; }
    const starred = Boolean(stars[id]);
    tasks.push({ id, title: t.text, detail, status: "open", starred, originUrl: url, tag: "To do" });
    if (starred) featured.push({ id, title: t.text, detail, meta: "To do", originUrl: url, completable: true, tag: "To do" });
  }

  const pursuitStatus = (s: string) => /^(active|building)$/i.test((s || "").trim());
  const pursuits: LifeHubTask[] = state.ideas
    .filter(i => !i.deletedAt && (i.active || pursuitStatus(i.status)))
    .map(i => ({
      id: `pursuit:${i.id}`,
      title: i.title || "Untitled",
      detail: i.category || undefined,
      status: "open",
      tag: pursuitStatus(i.status) ? i.status.trim() : "Active",
      originUrl: `${ORIGIN_URL}#/idea/${encodeURIComponent(i.id)}`,
    }));

  return {
    source: INCOME_SOURCE,
    shelves: [{ id: "pursuits", label: "Active pursuits", items: pursuits }],
    metrics: {
      // Open tasks on active items + Overview to-dos (Life Hub shows this as its to-do count)
      activeTasks: tasks.filter(t => t.status === "open" && !t.shelf).length,
      active: active.length,
      // Investments are left out of "not active" on purpose
      inactive: items.filter(i => !i.active && i.collection === "ideas").length,
    },
    featured,
    tasks,
    refreshedAt: new Date().toISOString(),
  };
}

export function postIncomeSnapshot(state: AppState, target?: MessageEventSource | null, origin: string = LIFE_HUB_ORIGIN) {
  // The bundled September seed (used when the Sheets bridge can't load, e.g. inside Life Hub's hidden
  // frame) is not Randy's real lab: sending it would overwrite Life Hub's pursuits/tasks with stale data.
  if ((state as AppState & { staticSeed?: boolean }).staticSeed) return;
  const message = { type: "randys-workroom:snapshot" as const, payload: buildIncomeSnapshot(state) };
  queueSnapshotRow(message.payload);
  const fanout: string[] = origin === LIFE_HUB_ORIGIN ? [...LIFE_HUB_ORIGINS] : [origin];
  try {
    if (target && "postMessage" in target) (target as Window).postMessage(message, { targetOrigin: origin });
  } catch { /* ignore */ }
  for (const o of fanout) {
    try {
      if (window.opener && !window.opener.closed) window.opener.postMessage(message, o);
    } catch { /* ignore */ }
    try {
      if (window.parent !== window) window.parent.postMessage(message, o);
    } catch { /* ignore */ }
  }
}

type BridgeHandlers = {
  getState: () => AppState | null;
  /** Mark one Overview to-do (`labTasks`) done (Life Hub "Done"). */
  completeTodo?: (todoId: string) => Promise<void> | void;
  /** Mark one task on an idea / investment done (Life Hub "Done"). */
  completeTask?: (collection: "ideas" | "investments", itemId: string, taskId: string) => Promise<void> | void;
  onSnapshot?: () => void;
};

export function attachIncomeLifeHubBridge(handlers: BridgeHandlers) {
  const onMessage = async (event: MessageEvent) => {
    if (!isLifeHubOrigin(event.origin)) return;
    const type = event.data?.type;
    if (type === "randys-workroom:request") {
      const state = handlers.getState();
      if (state) postIncomeSnapshot(state, event.source, event.origin);
      return;
    }
    const payload = event.data?.payload || {};
    if (payload.source && payload.source !== INCOME_SOURCE) return;
    const rawId = String(payload.id || "");
    if (!rawId) return;

    if (type === "randys-workroom:star") {
      const want = typeof payload.starred === "boolean" ? payload.starred : !isIncomeStarred(rawId);
      setIncomeStarred(rawId, want);
      const state = handlers.getState();
      if (state) postIncomeSnapshot(state, event.source, event.origin);
      handlers.onSnapshot?.();
      return;
    }

    if (type === "randys-workroom:complete") {
      const ref = parseTaskHubId(rawId);
      if (ref && handlers.completeTask) await handlers.completeTask(ref.collection, ref.itemId, ref.taskId);
      else if (rawId.startsWith("todo:") && handlers.completeTodo) await handlers.completeTodo(rawId.slice(5));
      setIncomeStarred(rawId, false);
      const state = handlers.getState();
      if (state) postIncomeSnapshot(state, event.source, event.origin);
      handlers.onSnapshot?.();
    }
  };

  window.addEventListener("message", onMessage);
  return () => window.removeEventListener("message", onMessage);
}

/**
 * Life Hub only got a fresh snapshot when the lab was opened from it, so merged/deleted pursuits lingered
 * there. The snapshot also goes into the shared venture-lists rows (`_income/m/snapshot`); Life Hub's
 * minute sync re-posts it to itself (same github.io origin). Sent only when it really changed.
 */
const SNAP_SIG_KEY = "ivl-snapshot-row-sig";
let snapTimer: ReturnType<typeof setTimeout> | undefined;
function queueSnapshotRow(snapshot: LifeHubSnapshot) {
  if (typeof window === "undefined" || !lifeHubKey()) return;
  clearTimeout(snapTimer);
  snapTimer = setTimeout(() => {
    const { refreshedAt: _r, ...rest } = snapshot;
    void _r;
    const sig = JSON.stringify(rest);
    try { if (localStorage.getItem(SNAP_SIG_KEY) === sig) return; } catch { /* storage off */ }
    const row = { t: "meta", p: "_income", id: "snapshot", snapshot, at: new Date().toISOString() } as unknown as VentureRow;
    pushRows({ "_income/m/snapshot": row })
      .then(() => { try { localStorage.setItem(SNAP_SIG_KEY, sig); } catch { /* storage off */ } })
      .catch(() => undefined);
  }, 2500);
}
