"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Archive, ArrowDown, Check, ChevronLeft, Clock, FolderInput, FolderMinus, Merge, Search, Pencil, Plus, Power, ChevronRight, Undo2, ArrowUp, ArrowUpRight, FlaskConical, LayoutGrid, Rows3, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { categoryColor, ideaCategory, normalizeTitle, ideaGroups, isAvoided, isInvestmentIdea, isSetAside, monthYear, moneyRange, startupMax, statusRank, timeToMoney, type Idea } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { useLab } from "./store";
import { ActiveBadge, openTaskCount } from "./tracking";
import { Empty, StatusPill } from "./ui";


// ---------------------------------------------------------------------------
// Right-click / long-press menu
// ---------------------------------------------------------------------------

let lastMenuAt = 0;
export type MenuOpen = (idea: Idea, x: number, y: number) => void;

/** Spread onto a card/row: right-click opens the menu; on touch, a long press does. */
function menuHandlers(idea: Idea, open?: MenuOpen) {
  if (!open) return {};
  let timer: number | undefined;
  let start: { x: number; y: number } | null = null;
  const clear = () => { window.clearTimeout(timer); start = null; };
  return {
    onClickCapture: (e: React.MouseEvent) => { if (Date.now() - lastMenuAt < 900) { e.stopPropagation(); e.preventDefault(); } },
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); lastMenuAt = Date.now(); open(idea, e.clientX, e.clientY); },
    onPointerDown: (e: RPointerEvent) => {
      if (e.pointerType === "mouse") return;
      start = { x: e.clientX, y: e.clientY };
      timer = window.setTimeout(() => { if (start) { lastMenuAt = Date.now(); open(idea, start.x, start.y); start = null; } }, 500);
    },
    onPointerMove: (e: RPointerEvent) => { if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) clear(); },
    onPointerUp: clear, onPointerCancel: clear, onPointerLeave: clear,
  };
}

/** Flip an idea's Active flag with an Undo toast. Shared by the menu, cards and table rows. */
function useSetActive() {
  const { update } = useLab();
  return async (idea: Idea, next: boolean) => {
    if (await update("ideas", idea.id, { active: next })) {
      toast(next ? `“${idea.title}” is active` : `“${idea.title}” is not active`, {
        action: { label: "Undo", onClick: () => void update("ideas", idea.id, { active: !next }) },
      });
    }
  };
}

/** Put an idea in a group (or take it out) with an Undo toast. */
function useSetGroup() {
  const { update } = useLab();
  return async (idea: Idea, group: string | null) => {
    const before = idea.group ?? null;
    if (await update("ideas", idea.id, { group })) {
      toast(group ? `“${idea.title}” → ${group}` : `“${idea.title}” left ${before ?? "its group"}`, {
        action: { label: "Undo", onClick: () => void update("ideas", idea.id, { group: before }) },
      });
    }
  };
}

function IdeaMenu({ menu, onClose }: { menu: { idea: Idea; x: number; y: number }; onClose: () => void }) {
  const { update, archive, go, data, save, route } = useLab();
  const setActive = useSetActive();
  const setGroup = useSetGroup();
  const ref = useRef<HTMLDivElement>(null);
  const [picking, setPicking] = useState(false);
  const [combining, setCombining] = useState(false);
  const [q, setQ] = useState("");
  const [newGroup, setNewGroup] = useState("");
  const groups = useMemo(() => ideaGroups(data.ideas), [data.ideas]);
  const { idea } = menu;
  useEffect(() => {
    const close = () => onClose();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const down = (e: Event) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    window.addEventListener("pointerdown", down);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);
  const left = Math.max(8, Math.min(menu.x, window.innerWidth - 208));
  const top = Math.max(8, Math.min(menu.y, window.innerHeight - (picking || combining ? 380 : 280)));
  // Ideas to fold this one into: same-category and similar names first.
  const words = new Set(normalizeTitle(idea.title).split(/\W+/).filter(w => w.length > 3));
  const targets = data.ideas.filter(i => i.id !== idea.id && (!q.trim() || i.title.toLowerCase().includes(q.trim().toLowerCase())))
    .map(i => ({ i, score: normalizeTitle(i.title).split(/\W+/).filter(w => words.has(w)).length * 2 + (ideaCategory(i) === ideaCategory(idea) ? 1 : 0) }))
    .sort((a, b) => b.score - a.score || a.i.title.localeCompare(b.i.title)).map(x => x.i);
  const combine = async (into: Idea) => {
    onClose();
    if (!window.confirm(`Combine “${idea.title}” into “${into.title}”?\n\n“${into.title}” stays. Its empty details are filled from “${idea.title}”, and the tasks, research, assumptions and notes move over. “${idea.title}” is then removed (also from the Sheet).`)) return;
    const ok = await save({ op: "combine", collection: "ideas", id: idea.id, into: into.id });
    if (ok) {
      toast(`Combined into “${into.title}”`);
      if (route.page === "idea" && route.id === idea.id) go(`idea/${into.id}`);
    }
  };
  const pick = (g: string | null) => { onClose(); if ((idea.group ?? null) !== g) void setGroup(idea, g); };
  const setMaybe = async (value: boolean) => {
    onClose();
    if (await update("ideas", idea.id, { maybeLater: value })) {
      toast(value ? `Moved “${idea.title}” to Dormant` : `Moved “${idea.title}” back`, {
        action: { label: "Undo", onClick: () => void update("ideas", idea.id, { maybeLater: !value }) },
      });
    }
  };
  return (
    <div ref={ref} role="menu" className="idea-menu" style={{ left, top }} onContextMenu={e => e.preventDefault()}>
      <div className="idea-menu-title">{idea.title}</div>
      {combining ? (
        <>
          <button role="menuitem" type="button" className="menu-back" onClick={() => setCombining(false)}><ChevronLeft className="size-4" /> Combine into…</button>
          <div className="menu-new"><Search className="size-4" /><input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Find the one to keep…" aria-label="Find idea" /></div>
          <div className="menu-scroll">
            {targets.slice(0, 40).map(t => (
              <button key={t.id} role="menuitem" type="button" onClick={() => void combine(t)}>
                <span className="menu-dot" style={{ background: categoryColor(ideaCategory(t)) ?? undefined }} /> {t.title}
              </button>
            ))}
          </div>
        </>
      ) : picking ? (
        <>
          <button role="menuitem" type="button" className="menu-back" onClick={() => setPicking(false)}><ChevronLeft className="size-4" /> Move to group</button>
          <div className="menu-scroll">
            {groups.map(g => (
              <button key={g} role="menuitem" type="button" onClick={() => pick(g)}>
                {idea.group === g ? <Check className="size-4" /> : <span className="size-4" />} {g}
              </button>
            ))}
          </div>
          <form className="menu-new" onSubmit={e => { e.preventDefault(); const g = newGroup.trim(); if (g) pick(g); }}>
            <Plus className="size-4" />
            <input autoFocus value={newGroup} onChange={e => setNewGroup(e.target.value)} placeholder="New group…" aria-label="New group name" />
          </form>
          {idea.group && <button role="menuitem" type="button" onClick={() => pick(null)}><FolderMinus className="size-4" /> Remove from group</button>}
        </>
      ) : <>
      <button role="menuitem" type="button" onClick={() => { onClose(); go(`idea/${idea.id}`); }}><ArrowUpRight className="size-4" /> Open</button>
      <button role="menuitem" type="button" onClick={() => setPicking(true)}>
        <FolderInput className="size-4" /> {idea.group ? "Change group…" : "Move to group…"}
      </button>
      <button role="menuitem" type="button" onClick={() => setCombining(true)}>
        <Merge className="size-4" /> Combine into…
      </button>
      <button role="menuitem" type="button" onClick={() => { onClose(); void setActive(idea, !idea.active); }}>
        <Power className="size-4" /> {idea.active ? "Mark not active" : "Mark active"}
      </button>
      <button role="menuitem" type="button" onClick={() => void setMaybe(!idea.maybeLater)}>
        {idea.maybeLater ? <Undo2 className="size-4" /> : <Clock className="size-4" />} {idea.maybeLater ? "Wake up (move back)" : "Mark dormant"}
      </button>
      <button role="menuitem" type="button" className="danger" onClick={() => { onClose(); void archive("ideas", idea.id, idea.title); }}>
        <Archive className="size-4" /> Delete
      </button>
      </>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------

export type CardMetric = { label: string; value: (idea: Idea) => ReactNode };

export const DEFAULT_METRICS: CardMetric[] = [
  { label: "Startup", value: i => (startupMax(i) === null ? "—" : moneyRange(i.startupLow, i.startupHigh)) },
  { label: "Build", value: i => i.buildTime || "—" },
  { label: "First $", value: timeToMoney },
  { label: "Earns / mo", value: i => (i.monthlyLow === null && i.monthlyHigh === null ? "—" : moneyRange(i.monthlyLow, i.monthlyHigh, true)) },
];

export function IdeaCard({ idea, metrics = DEFAULT_METRICS, onMenu }: { idea: Idea; metrics?: CardMetric[]; onMenu?: MenuOpen }) {
  const { go, data } = useLab();
  const setActive = useSetActive();
  const running = data.actuals.get(idea.id)?.running ?? 0;
  const todo = openTaskCount(idea.tasks);
  const summary = (idea.description || idea.personalFitAngle || idea.howItEarns || "").replace(/income-opportunity pipeline/gi, "income plan");
  const kicker = (isInvestmentIdea(idea) ? [idea.category] : [idea.horizon, idea.opportunityType, idea.incomeStyle]).filter(Boolean).join(" · ");
  return (
    <button type="button" onClick={() => go(`idea/${idea.id}`)} className="idea-card" title={ideaCategory(idea)}
      style={{ "--cat": categoryColor(ideaCategory(idea)) } as React.CSSProperties} {...menuHandlers(idea, onMenu)}>
      <div className="card-title-row">
        <h3 className="idea-card-title">{idea.title}</h3>
        <ActiveBadge active={idea.active} compact onToggle={onMenu ? next => setActive(idea, next) : undefined} />
      </div>
      {summary && <p className="idea-card-desc">{summary}</p>}
      <dl className="card-metrics">
        {metrics.map(m => (
          <div key={m.label}>
            <dt>{m.label}</dt>
            <dd>{m.value(idea)}</dd>
          </div>
        ))}
      </dl>
      <div className="idea-card-foot">
        <StatusPill status={idea.status} />
        {running > 0 && <span className="testing-flag" title={`${running} experiment running`}><FlaskConical className="size-3" /> Testing</span>}
        <span className="truncate" title={kicker}>{kicker}</span>
        {todo > 0 && <span className="ml-auto shrink-0">{todo} task{todo === 1 ? "" : "s"}</span>}
      </div>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------

export type Column = {
  key: string;
  label: string;
  value: (idea: Idea) => string | number | null;
  render?: (idea: Idea) => ReactNode;
  numeric?: boolean;
};

export function IdeaTable({ ideas, columns, onMenu }: { ideas: Idea[]; columns: Column[]; onMenu?: MenuOpen }) {
  const setActive = useSetActive();
  const { go } = useLab();
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const rows = useMemo(() => {
    if (!sort) return ideas;
    const col = columns.find(c => c.key === sort.key);
    if (!col) return ideas;
    return [...ideas].sort((a, b) => {
      const va = col.value(a);
      const vb = col.value(b);
      if (va === null || va === "") return 1;
      if (vb === null || vb === "") return -1;
      return (typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb))) * sort.dir;
    });
  }, [ideas, columns, sort]);

  return (
    <div className="table-wrap">
      <table className="lab-table">
        <thead>
          <tr>
            <th scope="col" className="sticky-col" aria-sort={ariaSort(sort?.key === "title" ? sort.dir : 0)}>
              <SortButton label="Opportunity" active={sort?.key === "title" ? sort.dir : 0}
                onClick={() => setSort(s => ({ key: "title", dir: s?.key === "title" && s.dir === 1 ? -1 : 1 }))} />
            </th>
            {columns.map(c => (
              <th key={c.key} scope="col" className={cn(c.numeric && "num")} aria-sort={ariaSort(sort?.key === c.key ? sort.dir : 0)}>
                <SortButton label={c.label} active={sort?.key === c.key ? sort.dir : 0}
                  onClick={() => setSort(s => ({ key: c.key, dir: s?.key === c.key && s.dir === -1 ? 1 : -1 }))} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(i => (
            <tr key={i.id} {...menuHandlers(i, onMenu)} onClick={() => go(`idea/${i.id}`)} tabIndex={0} onKeyDown={e => { if (e.key === "Enter") go(`idea/${i.id}`); }}>
              <th scope="row" className="sticky-col">
                <span className="table-title">{i.title} <ActiveBadge active={i.active} compact onToggle={onMenu ? next => setActive(i, next) : undefined} /></span>
                <span className="table-sub">{i.category}</span>
              </th>
              {columns.map(c => (
                <td key={c.key} className={cn(c.numeric && "num")}>{c.render ? c.render(i) : c.value(i) ?? "—"}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const ariaSort = (dir: number) => (dir === 1 ? "ascending" : dir === -1 ? "descending" : "none");

function SortButton({ label, active, onClick }: { label: string; active: number; onClick: () => void }) {
  return (
    <button type="button" className="sort-button" onClick={onClick}>
      {label}
      {active === 1 ? <ArrowUp className="size-3" /> : active === -1 ? <ArrowDown className="size-3" /> : null}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Library: filters + sort + card/table toggle
// ---------------------------------------------------------------------------

export type FilterDef =
  | { key: string; label: string; kind: "choice"; get: (idea: Idea) => string; options?: string[] }
  | { key: string; label: string; kind: "min" | "max"; get: (idea: Idea) => number | null; unit?: "money" | "score" }
  | { key: string; label: string; kind: "toggle"; get: (idea: Idea) => boolean };

export type SortDef = { key: string; label: string; value: (idea: Idea) => number | string | null; dir: 1 | -1 };

type FilterValue = string | number | boolean | null;

// Libraries only render after the client has loaded state, so reading storage here is safe.
function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  const set = (next: T) => {
    setValue(next);
    try { window.localStorage.setItem(key, JSON.stringify(next)); } catch { /* storage unavailable */ }
  };
  return [value, set] as const;
}

export function OpportunityLibrary({
  ideas, filters, sorts, columns, metrics, storageKey, emptyTitle = "Nothing here yet", emptyText, toolbarExtra, groupBy, groupOrder, showDormant = false,
}: {
  ideas: Idea[];
  filters: FilterDef[];
  sorts: SortDef[];
  columns: Column[];
  metrics?: CardMetric[];
  storageKey: string;
  emptyTitle?: string;
  emptyText: string;
  toolbarExtra?: ReactNode;
  groupBy?: (idea: Idea) => string;
  /** The list is the dormant shelf itself: show set-aside ideas as the main list, no fold. */
  showDormant?: boolean;
  /** Fixed order for groupBy sections (others follow). */
  groupOrder?: string[];
}) {
  const { go, update } = useLab();
  const [view, setView] = useStored<"cards" | "table">(`lab:view:${storageKey}`, "cards");
  // Name A–Z is always offered and is the default.
  const allSorts = useMemo<SortDef[]>(() => [{ key: "az", label: "Name A–Z", value: i => i.title.trim().toLowerCase(), dir: 1 }, ...sorts.filter(s => s.key !== "az")], [sorts]);
  const [sortKey, setSortKey] = useStored(`lab:sort2:${storageKey}`, "az");
  const [values, setValues] = useState<Record<string, FilterValue>>({});
  const [text, setText] = useState("");
  const [menu, setMenu] = useState<{ idea: Idea; x: number; y: number } | null>(null);
  const openMenu: MenuOpen = (idea, x, y) => setMenu({ idea, x, y });
  const maybe = useMemo(() => showDormant ? [] : ideas.filter(isSetAside), [ideas, showDormant]);
  const mainIdeas = useMemo(() => showDormant ? ideas : ideas.filter(i => !isSetAside(i)), [ideas, showDormant]);

  const active = Object.entries(values).filter(([, v]) => v !== null && v !== "" && v !== false);

  const visible = useMemo(() => {
    const q = text.trim().toLowerCase();
    let list = mainIdeas.filter(i => {
      if (q && !`${i.title} ${i.category} ${i.description} ${i.personalFitAngle} ${i.notes}`.toLowerCase().includes(q)) return false;
      for (const f of filters) {
        const v = values[f.key];
        if (v === null || v === undefined || v === "" || v === false) continue;
        if (f.kind === "choice" && f.get(i) !== v) return false;
        if (f.kind === "toggle" && !f.get(i)) return false;
        if (f.kind === "min") { const x = f.get(i); if (x === null || x < Number(v)) return false; }
        if (f.kind === "max") { const x = f.get(i); if (x === null || x > Number(v)) return false; }
      }
      return true;
    });
    const sort = allSorts.find(s => s.key === sortKey) ?? allSorts[0];
    if (sort) {
      list = [...list].sort((a, b) => {
        const r = sort.key === "az" ? 0 : statusRank(a) - statusRank(b);
        if (r) return r;
        const va = sort.value(a);
        const vb = sort.value(b);
        if (va === null || va === "") return 1;
        if (vb === null || vb === "") return -1;
        return (typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb))) * sort.dir;
      });
    }
    return list;
  }, [mainIdeas, filters, values, text, allSorts, sortKey]);

  const choices = (f: Extract<FilterDef, { kind: "choice" }>) =>
    f.options ?? [...new Set(ideas.map(f.get).filter(Boolean))].sort();

  const groups = useMemo(() => {
    if (!groupBy) return null;
    const map = new Map<string, Idea[]>();
    for (const i of visible) map.set(groupBy(i), [...(map.get(groupBy(i)) ?? []), i]);
    const rank = (k: string) => { const n = groupOrder?.indexOf(k) ?? -1; return n < 0 ? 99 : n; };
    return [...map.entries()].sort((x, y) => rank(x[0]) - rank(y[0]));
  }, [visible, groupBy, groupOrder]);

  // Every list is grouped: your own groups ("Make money with AI"…) first, then each
  // idea's category (Content & Media, Services…), both A–Z with "Other" last.
  const named = useMemo(() => {
    if (groupBy) return null;
    const own = new Map<string, Idea[]>();
    const cats = new Map<string, Idea[]>();
    for (const i of visible) {
      const g = (i.group ?? "").trim();
      const map = g ? own : cats;
      const key = g || ideaCategory(i);
      map.set(key, [...(map.get(key) ?? []), i]);
    }
    const az = ([a]: [string, Idea[]], [b]: [string, Idea[]]) => (a === "Other" ? 1 : b === "Other" ? -1 : a.localeCompare(b));
    return [
      ...[...own.entries()].sort(az).map(([name, list]) => ({ name, list, custom: true })),
      ...[...cats.entries()].sort(az).map(([name, list]) => ({ name, list, custom: false })),
    ];
  }, [visible, groupBy]);
  const [collapsed, setCollapsed] = useStored<string[]>("lab:groups-collapsed", []);
  const toggleGroup = (g: string) => setCollapsed(collapsed.includes(g) ? collapsed.filter(x => x !== g) : [...collapsed, g]);
  const content = (list: Idea[]) => view === "table"
    ? <IdeaTable ideas={list} columns={columns} onMenu={openMenu} />
    : <div className="idea-grid">{list.map(i => <IdeaCard key={i.id} idea={i} metrics={metrics} onMenu={openMenu} />)}</div>;

  return (
    <div className="library">
      <div className="library-toolbar">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <Input value={text} onChange={e => setText(e.target.value)} placeholder="Filter by name…" className="library-search" aria-label="Filter by name" />
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="toolbar-button">
                <SlidersHorizontal /> Filters{active.length ? ` · ${active.length}` : ""}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="filter-panel">
              <div className="filter-grid">
                {filters.map(f => (
                  <label key={f.key} className={cn("filter-field", f.kind === "toggle" && "toggle")}>
                    <span>{f.label}</span>
                    {f.kind === "choice" ? (
                      <select value={String(values[f.key] ?? "")} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value || null }))}>
                        <option value="">Any</option>
                        {choices(f).map(o => <option key={o} value={o}>{o}</option>)}
                      </select>
                    ) : f.kind === "toggle" ? (
                      <input type="checkbox" checked={Boolean(values[f.key])} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.checked }))} />
                    ) : (
                      <Input type="number" inputMode="decimal" value={values[f.key] === null || values[f.key] === undefined ? "" : String(values[f.key])}
                        placeholder={f.kind === "min" ? "At least" : "At most"}
                        onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value === "" ? null : Number(e.target.value) }))} />
                    )}
                  </label>
                ))}
              </div>
              {active.length > 0 && <Button variant="ghost" size="sm" className="mt-3" onClick={() => setValues({})}><X /> Clear filters</Button>}
            </PopoverContent>
          </Popover>
          {allSorts.length > 1 && (
            <select value={sortKey} onChange={e => setSortKey(e.target.value)} className="toolbar-select" aria-label="Sort">
              {allSorts.map(s => <option key={s.key} value={s.key}>Sort: {s.label}</option>)}
            </select>
          )}
          {toolbarExtra}
        </div>
        <div className="view-toggle" role="group" aria-label="View">
          <button type="button" aria-pressed={view === "cards"} onClick={() => setView("cards")} title="Cards"><LayoutGrid className="size-4" /></button>
          <button type="button" aria-pressed={view === "table"} onClick={() => setView("table")} title="Table"><Rows3 className="size-4" /></button>
        </div>
      </div>

      {active.length > 0 && (
        <div className="filter-chips">
          {active.map(([key, v]) => {
            const f = filters.find(x => x.key === key);
            const label = f?.kind === "toggle" ? f.label : f?.kind === "min" ? `${f.label} ≥ ${v}` : f?.kind === "max" ? `${f.label} ≤ ${v}` : `${f?.label}: ${v}`;
            return (
              <button key={key} type="button" className="filter-chip" onClick={() => setValues(vals => ({ ...vals, [key]: null }))}>
                {label} <X className="size-3" />
              </button>
            );
          })}
        </div>
      )}

      <p className="library-count"><strong>{visible.length}</strong> of {mainIdeas.length} opportunities</p>

      {visible.length === 0 ? (
        <Empty title={emptyTitle} text={active.length || text ? "No opportunities match these filters." : emptyText} />
      ) : named ? (
        <div className="idea-groups">
          {named.map(g => (
            <GroupSection key={(g.custom ? "g:" : "c:") + g.name} name={g.name} ideas={g.list} custom={g.custom}
              open={!collapsed.includes(g.name)} onToggle={() => toggleGroup(g.name)}>{content(g.list)}</GroupSection>
          ))}
        </div>
      ) : view === "table" ? (
        <IdeaTable ideas={visible} columns={columns} onMenu={openMenu} />
      ) : groups ? (
        <div className="grid gap-10">
          {groups.map(([name, list]) => (
            <section key={name}>
              <h3 className="group-title">{name} <span>{list.length}</span></h3>
              <div className="idea-grid">{list.map(i => <IdeaCard key={i.id} idea={i} metrics={metrics} onMenu={openMenu} />)}</div>
            </section>
          ))}
        </div>
      ) : (
        <div className="idea-grid">{visible.map(i => <IdeaCard key={i.id} idea={i} metrics={metrics} onMenu={openMenu} />)}</div>
      )}
      {maybe.length > 0 && (
        <details className="maybe-later">
          <summary><ChevronRight className="size-4 maybe-chevron" /> Dormant <span>{maybe.length}</span></summary>
          <ul>
            {maybe.map(i => (
              <li key={i.id} {...menuHandlers(i, openMenu)}>
                <button type="button" onClick={() => go(`idea/${i.id}`)}>{i.title}</button>
                {isAvoided(i)
                  ? <span className="maybe-back">Avoid for now</span>
                  : <button type="button" className="maybe-back" onClick={() => void update("ideas", i.id, { maybeLater: false })}>Move back</button>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {menu && <IdeaMenu menu={menu} onClose={() => setMenu(null)} />}
    </div>
  );
}

/** One of your groups: collapsible header with count, combined earning range and rename. */
function GroupSection({ name, ideas, custom, open, onToggle, children }: { name: string; ideas: Idea[]; custom: boolean; open: boolean; onToggle: () => void; children: ReactNode }) {
  const { data, update } = useLab();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const lows = ideas.map(i => i.monthlyLow ?? i.monthlyHigh).filter((x): x is number => x !== null);
  const highs = ideas.map(i => i.monthlyHigh ?? i.monthlyLow).filter((x): x is number => x !== null);
  const earn = lows.length || highs.length ? moneyRange(lows.reduce((a, b) => a + b, 0), highs.reduce((a, b) => a + b, 0), true) : null;
  const activeCount = ideas.filter(i => i.active).length;
  // A category's own color; your groups take the color of most of their ideas.
  const color = categoryColor(custom ? mostCommon(ideas.map(ideaCategory)) : name);
  const rename = () => {
    setEditing(false);
    const next = draft.trim();
    if (!next || next === name) return;
    // Rename everywhere: Opportunities, Businesses and Ideas share the group list.
    for (const i of data.ideas) if ((i.group ?? "").trim() === name) void update("ideas", i.id, { group: next });
    toast(`Renamed “${name}” to “${next}”`);
  };
  return (
    <section className={cn("idea-group", !open && "closed", custom && "custom")} style={{ "--cat": color } as React.CSSProperties}>
      <div className="ig-head">
        <span className="ig-swatch" aria-hidden />
        <button type="button" className="ig-toggle" onClick={onToggle} aria-expanded={open}>
          <ChevronRight className="size-4 ig-chevron" />
          {!editing && <span className="ig-name">{name}</span>}
        </button>
        {editing ? (
          <form onSubmit={e => { e.preventDefault(); rename(); }} className="ig-rename">
            <input autoFocus value={draft} onChange={e => setDraft(e.target.value)} onBlur={rename} onKeyDown={e => { if (e.key === "Escape") { setDraft(name); setEditing(false); } }} aria-label="Group name" />
          </form>
        ) : custom && (
          <button type="button" className="ig-edit" title="Rename group" aria-label={`Rename ${name}`} onClick={() => { setDraft(name); setEditing(true); }}><Pencil className="size-3" /></button>
        )}
        <span className="ig-count">{ideas.length}</span>
        {activeCount > 0 && <span className="ig-meta">{activeCount} active</span>}
        {earn && <span className="ig-meta">{earn} combined</span>}
      </div>
      {open && children}
    </section>
  );
}

const mostCommon = (xs: string[]) => {
  const n = new Map<string, number>();
  for (const x of xs) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Other";
};
