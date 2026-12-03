/**
 * Named task lists for each idea, shared with Life Hub (where an active pursuit is a project).
 *
 * Stored in Life Hub's Worker (`/api/venture-lists`), not in Sheets: one row per list
 * (`<idea>/l/<id>`) and per task (`<idea>/t/<id>`), each with `at`; the newest change per row wins and
 * deletes stay as `gone` rows. Both sites live on the same github.io origin, so this reads Life Hub's
 * backup key from localStorage (`lifehub-sync`). Without it the old single task list is used.
 * Life Hub-only details (finance rows, pins…) travel in `x` and are kept untouched here.
 */
import type { LabTask } from "./domain";

const URL_ = (import.meta as ImportMeta & { env?: { VITE_LIFEHUB_WORKER?: string } }).env?.VITE_LIFEHUB_WORKER
  || "https://frontier-work-room.randymcfarland1227.workers.dev/api/venture-lists";
const MIGRATED_KEY = "ivl-venture-lists-ideas";

export type ListRow = { t: "list"; p: string; id: string; name: string; order: number; x?: Record<string, unknown>; at: string; gone?: boolean };
export type TaskRow = {
  t: "task"; p: string; id: string; list: string; order: number; text: string; done: boolean;
  doneAt?: string; note?: string; due?: string; x?: Record<string, unknown>; at: string; gone?: boolean;
};
/** One per idea (`<idea>/m/card`): the Notes / Path to achieve text and the Life Hub % ring switch. */
export type MetaRow = { t: "meta"; p: string; id: "card"; notes?: string; noRing?: boolean; at: string; gone?: boolean };
export type VentureRow = ListRow | TaskRow | MetaRow;
export type Rows = Record<string, VentureRow>;

export const listKey = (p: string, id: string) => `${p}/l/${id}`;
export const taskKey = (p: string, id: string) => `${p}/t/${id}`;
export const metaKey = (p: string) => `${p}/m/card`;

export function lifeHubKey(): string | null {
  try {
    const raw = localStorage.getItem("lifehub-sync");
    const key = raw ? (JSON.parse(raw) as { key?: string }).key : undefined;
    return key && key.length >= 24 ? key : null;
  } catch {
    return null;
  }
}

async function call(rows?: Rows): Promise<Rows> {
  const key = lifeHubKey();
  if (!key) throw new Error("no_key");
  const res = await fetch(URL_, {
    method: rows ? "POST" : "GET",
    headers: { "X-Sync-Key": key, ...(rows ? { "Content-Type": "application/json" } : {}) },
    ...(rows ? { body: JSON.stringify({ rows }) } : {}),
    cache: "no-store",
  });
  const data = (await res.json()) as { ok?: boolean; rows?: Rows; error?: string };
  if (!res.ok || !data.ok || !data.rows) throw new Error(data.error || `HTTP ${res.status}`);
  return data.rows;
}
export const fetchRows = () => call();
export const pushRows = (rows: Rows) => call(rows);

/** Ideas whose tasks now live in lists (the Life Hub snapshot stops sending their old tasks, so nothing shows twice). */
export function listIdeas(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(MIGRATED_KEY) || "[]") as string[]);
  } catch {
    return new Set();
  }
}
export function rememberListIdeas(rows: Rows) {
  try {
    const ids = new Set(Object.values(rows).filter(r => r.t !== "meta").map(r => r.p));
    localStorage.setItem(MIGRATED_KEY, JSON.stringify([...ids]));
  } catch { /* storage off */ }
}

/** First time an idea is opened with lists: its old tasks become a list called "Tasks" (fixed ids, so two devices agree). */
export function migrationRows(p: string, tasks: LabTask[] | undefined): Rows {
  if (!tasks?.length) return {};
  const at = new Date().toISOString();
  const out: Rows = { [listKey(p, "tasks")]: { t: "list", p, id: "tasks", name: "Tasks", order: 0, at } };
  tasks.forEach((t, i) => {
    out[taskKey(p, t.id)] = { t: "task", p, id: t.id, list: "tasks", order: i, text: t.text, done: t.done, ...(t.doneAt ? { doneAt: t.doneAt } : {}), at };
  });
  return out;
}

export type ViewList = ListRow & { tasks: TaskRow[] };
/** One idea's rows → its lists in order, each with its tasks in order. */
export function listsFor(p: string, rows: Rows): ViewList[] {
  const live = Object.values(rows).filter(r => r.p === p && !r.gone);
  const lists = (live.filter(r => r.t === "list") as ListRow[]).sort((a, b) => a.order - b.order).map(l => ({ ...l, tasks: [] as TaskRow[] }));
  const byId = new Map(lists.map(l => [l.id, l]));
  for (const t of (live.filter(r => r.t === "task") as TaskRow[]).sort((a, b) => a.order - b.order)) {
    let l = byId.get(t.list);
    if (!l) {
      l = { t: "list", p, id: t.list, name: "Tasks", order: lists.length, at: t.at, tasks: [] };
      byId.set(l.id, l);
      lists.push(l);
    }
    l.tasks.push(t);
  }
  return lists;
}

export const hasRows = (p: string, rows: Rows) => Object.values(rows).some(r => r.p === p && r.t !== "meta");
