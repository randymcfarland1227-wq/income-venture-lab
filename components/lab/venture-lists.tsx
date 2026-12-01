"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Check, ListChecks, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { LabTask } from "@/lib/domain";
import { cn } from "@/lib/utils";
import {
  fetchRows, hasRows, lifeHubKey, listKey, listsFor, migrationRows, pushRows, rememberListIdeas, taskKey,
  type ListRow, type Rows, type TaskRow, type ViewList,
} from "@/lib/venture-lists";
import { TaskList } from "./tracking";

/**
 * An idea's task lists: several named lists, shared with the idea's project in Life Hub.
 * Edits show at once and are sent in the background (newest change per list / task wins);
 * changes made in Life Hub come in every 30 seconds and whenever this tab comes back.
 */
export function VentureLists({ ideaId, legacy, onLegacySave, className }: {
  ideaId: string;
  legacy?: LabTask[];
  onLegacySave: (next: LabTask[]) => Promise<unknown>;
  className?: string;
}) {
  const [rows, setRows] = useState<Rows | null>(null);
  const [failed, setFailed] = useState(false);
  const [noKey] = useState(() => !lifeHubKey());
  const pending = useRef<Rows>({});
  const sending = useRef(false);
  const latest = useRef<Rows>({});

  const adopt = useCallback((remote: Rows) => {
    // Keep our own unsent edits on top of what the Worker sent.
    const merged = { ...remote, ...pending.current };
    latest.current = merged;
    setRows(merged);
    rememberListIdeas(merged);
  }, []);

  const flush = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    try {
      while (Object.keys(pending.current).length) {
        const batch = pending.current;
        pending.current = {};
        try {
          adopt(await pushRows(batch));
          setFailed(false);
        } catch {
          pending.current = { ...batch, ...pending.current };
          setFailed(true);
          break;
        }
      }
    } finally {
      sending.current = false;
    }
  }, [adopt]);

  const put = useCallback((changes: Array<ListRow | TaskRow>) => {
    const at = new Date().toISOString();
    const next: Rows = {};
    for (const r of changes) next[r.t === "list" ? listKey(r.p, r.id) : taskKey(r.p, r.id)] = { ...r, at };
    pending.current = { ...pending.current, ...next };
    latest.current = { ...latest.current, ...next };
    setRows(latest.current);
    void flush();
  }, [flush]);

  // Load, move old tasks in once, then keep up with Life Hub.
  useEffect(() => {
    if (noKey) return;
    let alive = true;
    const pull = async () => {
      if (Object.keys(pending.current).length) return void flush();
      try {
        const remote = await fetchRows();
        if (!alive) return;
        if (!hasRows(ideaId, remote) && legacy?.length) {
          pending.current = { ...pending.current, ...migrationRows(ideaId, legacy) };
          adopt(remote);
          void flush();
        } else adopt(remote);
        setFailed(false);
      } catch {
        if (alive) setFailed(true);
      }
    };
    void pull();
    const every = window.setInterval(() => { if (document.visibilityState === "visible") void pull(); }, 30_000);
    const onShow = () => { if (document.visibilityState === "visible") void pull(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { alive = false; window.clearInterval(every); document.removeEventListener("visibilitychange", onShow); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ideaId, noKey]);

  // This device isn't linked to Life Hub: keep the old single list working.
  if (noKey) {
    return (
      <div className={className}>
        <TaskList tasks={legacy} onSave={onLegacySave} />
        <p className="vl-note">Open Life Hub once on this device to use several lists shared with Life Hub.</p>
      </div>
    );
  }

  const lists = rows ? listsFor(ideaId, rows) : [];
  const open = lists.reduce((n, l) => n + l.tasks.filter(t => !t.done).length, 0);

  const addList = (name: string) => {
    const id = crypto.randomUUID();
    put([{ t: "list", p: ideaId, id, name, order: lists.length ? Math.max(...lists.map(l => l.order)) + 1 : 0, at: "" }]);
  };
  const moveList = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= lists.length) return;
    const order = lists.map(l => l.id);
    [order[i], order[j]] = [order[j], order[i]];
    put(lists.filter(l => l.order !== order.indexOf(l.id)).map(l => strip({ ...l, order: order.indexOf(l.id) })));
  };
  const removeList = (l: ViewList) => {
    if (!window.confirm(`Delete the list “${l.name}” and its ${l.tasks.length} task${l.tasks.length === 1 ? "" : "s"}? This also removes it from Life Hub.`)) return;
    put([{ ...strip(l), gone: true }, ...l.tasks.map(t => ({ ...t, gone: true }))]);
  };

  return (
    <section className={cn("ws-card task-card vl-card", className)}>
      <div className="task-head">
        <p className="eyebrow flex items-center gap-2"><ListChecks className="size-3.5" aria-hidden /> Task lists</p>
        <span className="task-count">
          {rows === null ? (failed ? "Couldn't reach Life Hub" : "Loading…") : open ? `${open} to do` : lists.length ? "All done" : ""}
          {failed && rows !== null ? " · not saved yet, retrying" : ""}
        </span>
      </div>
      {rows !== null && !lists.length && <p className="task-empty">No lists yet. Start one below. Lists show up in this pursuit&apos;s Life Hub project too.</p>}
      <div className="vl-lists">
        {lists.map((l, i) => (
          <ListBlock key={l.id} list={l} first={i === 0} last={i === lists.length - 1}
            onRename={name => put([strip({ ...l, name })])}
            onMove={dir => moveList(i, dir)}
            onRemove={() => removeList(l)}
            onAdd={text => put([{ t: "task", p: ideaId, id: crypto.randomUUID(), list: l.id, order: l.tasks.length ? Math.max(...l.tasks.map(t => t.order)) + 1 : 0, text, done: false, at: "" }])}
            onToggle={t => put([{ ...t, done: !t.done, doneAt: t.done ? undefined : new Date().toISOString() }])}
            onRemoveTask={t => put([{ ...t, gone: true }])} />
        ))}
      </div>
      {rows !== null && <NewList onAdd={addList} />}
    </section>
  );
}

/** A list row without the tasks it was shown with. */
function strip(l: ViewList): ListRow {
  const { tasks: _tasks, ...row } = l;
  void _tasks;
  return row;
}

function ListBlock({ list, first, last, onRename, onMove, onRemove, onAdd, onToggle, onRemoveTask }: {
  list: ViewList; first: boolean; last: boolean;
  onRename: (name: string) => void; onMove: (dir: -1 | 1) => void; onRemove: () => void;
  onAdd: (text: string) => void; onToggle: (t: TaskRow) => void; onRemoveTask: (t: TaskRow) => void;
}) {
  const [text, setText] = useState("");
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState(list.name);
  const [showDone, setShowDone] = useState(false);
  const open = list.tasks.filter(t => !t.done);
  const done = list.tasks.filter(t => t.done).sort((a, b) => String(b.doneAt ?? "").localeCompare(String(a.doneAt ?? "")));
  const add = (e: FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    if (v) onAdd(v);
    setText("");
  };
  const saveName = (e?: FormEvent) => {
    e?.preventDefault();
    const v = name.trim();
    if (v && v !== list.name) onRename(v);
    setNaming(false);
  };
  return (
    <div className="vl-list">
      <div className="vl-list-head">
        {naming ? (
          <form onSubmit={saveName} className="vl-rename">
            <Input autoFocus value={name} onChange={e => setName(e.target.value)} onBlur={() => saveName()} aria-label="List name" />
          </form>
        ) : (
          <button type="button" className="vl-list-name" onClick={() => { setName(list.name); setNaming(true); }} title="Rename this list">
            {list.name} <Pencil className="size-3" aria-hidden />
          </button>
        )}
        <span className="vl-list-count">{open.length ? `${open.length} open` : list.tasks.length ? "Done" : ""}</span>
        <span className="vl-list-tools">
          <button type="button" onClick={() => onMove(-1)} disabled={first} aria-label={`Move ${list.name} up`} title="Move up"><ArrowUp className="size-3.5" /></button>
          <button type="button" onClick={() => onMove(1)} disabled={last} aria-label={`Move ${list.name} down`} title="Move down"><ArrowDown className="size-3.5" /></button>
          <button type="button" onClick={onRemove} aria-label={`Delete ${list.name}`} title="Delete list"><Trash2 className="size-3.5" /></button>
        </span>
      </div>
      {open.length > 0 && (
        <ul className="task-list">
          {open.map(t => <Row key={t.id} task={t} onToggle={onToggle} onRemove={onRemoveTask} />)}
        </ul>
      )}
      <form onSubmit={add} className="task-add">
        <Input value={text} onChange={e => setText(e.target.value)} placeholder={`Add to ${list.name}…`} aria-label={`New task in ${list.name}`} />
        <Button type="submit" variant="outline" className="rounded-full" disabled={!text.trim()}><Plus /> Add</Button>
      </form>
      {done.length > 0 && (
        <>
          <button type="button" className="task-done-toggle" onClick={() => setShowDone(s => !s)} aria-expanded={showDone}>
            {showDone ? "Hide" : "Show"} {done.length} completed
          </button>
          {showDone && <ul className="task-list done">{done.map(t => <Row key={t.id} task={t} onToggle={onToggle} onRemove={onRemoveTask} />)}</ul>}
        </>
      )}
    </div>
  );
}

function Row({ task, onToggle, onRemove }: { task: TaskRow; onToggle: (t: TaskRow) => void; onRemove: (t: TaskRow) => void }) {
  const fromHub = Boolean(task.x && (task.x.fin || task.x.pin || task.x.cal));
  return (
    <li className={cn("task-row", task.done && "done")}>
      <button type="button" className="task-check" onClick={() => onToggle(task)} aria-pressed={task.done}
        aria-label={task.done ? `Mark “${task.text}” as not done` : `Mark “${task.text}” as done`}>
        {task.done && <Check className="size-3" />}
      </button>
      <span className="task-text">
        {task.text}
        {fromHub && <span className="vl-tag" title="Linked in from Life Hub">Life Hub</span>}
        {task.due && <span className="vl-due">due {task.due}</span>}
        {task.note && <small className="vl-task-note">{task.note}</small>}
      </span>
      <button type="button" className="task-remove" onClick={() => onRemove(task)} aria-label={`Delete “${task.text}”`} title="Delete task">
        <X className="size-3.5" />
      </button>
    </li>
  );
}

function NewList({ onAdd }: { onAdd: (name: string) => void }) {
  const [name, setName] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = name.trim();
    if (!v) return;
    onAdd(v);
    setName("");
  };
  return (
    <form onSubmit={submit} className="task-add vl-new-list">
      <Input value={name} onChange={e => setName(e.target.value)} placeholder="New list name (e.g. Marketing, Supplies)…" aria-label="New list name" />
      <Button type="submit" className="rounded-full" disabled={!name.trim()}><Plus /> New list</Button>
    </form>
  );
}
