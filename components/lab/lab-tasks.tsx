"use client";

import { useMemo, useState } from "react";
import { Bell, BellOff, Check, Link2, Plus, X } from "lucide-react";
import { isInvestmentIdea, type Idea, type LabTodo } from "@/lib/domain";
import { NAV } from "./shell";
import { useLab } from "./store";

/** Pages a general to-do can point at (sidebar order). Lazy: shell.tsx imports this file too. */
const linkPages = (): Array<{ path: string; label: string }> => NAV.map(n => ({ path: n.path, label: n.label }));

const ideaSection = (i: Idea) =>
  i.ventureTrack === "Venture Studio" ? "Ventures" : i.ventureTrack === "Idea Vault" ? "Ideas & Inventions" : isInvestmentIdea(i) ? "Investments" : "Opportunities";

/** Open general to-dos (site-only `labTasks`), oldest first. */
export function useLabTodos() {
  const { state } = useLab();
  return useMemo(() => (state?.labTasks ?? []).filter(t => !t.deletedAt && !t.done)
    .sort((a, b) => String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? ""))), [state?.labTasks]);
}

export function todoLink(t: LabTodo, ideaById: Map<string, Idea>): { label: string; path: string } | null {
  if (t.linkIdeaId) {
    const idea = ideaById.get(t.linkIdeaId);
    return idea ? { label: idea.title, path: `idea/${idea.id}` } : null;
  }
  if (t.linkPage) {
    const page = linkPages().find(p => p.path === t.linkPage);
    return page ? { label: page.label, path: page.path } : null;
  }
  return null;
}

/** Link value in the picker: "" | "page:<path>" | "idea:<id>". */
const toFields = (v: string) => ({
  linkPage: v.startsWith("page:") ? v.slice(5) : null,
  linkIdeaId: v.startsWith("idea:") ? v.slice(5) : null,
});

export function LinkPicker({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  const { data } = useLab();
  const sections = useMemo(() => {
    const map = new Map<string, Idea[]>();
    for (const i of [...data.ideas].sort((a, b) => a.title.localeCompare(b.title))) map.set(ideaSection(i), [...(map.get(ideaSection(i)) ?? []), i]);
    return ["Ventures", "Opportunities", "Ideas & Inventions", "Investments"].filter(s => map.has(s)).map(s => [s, map.get(s)!] as const);
  }, [data.ideas]);
  return (
    <select value={value} onChange={e => onChange(e.target.value)} className={className ?? "todo-link-select"} aria-label="Link to">
      <option value="">No link</option>
      <optgroup label="Site pages">
        {linkPages().map(p => <option key={p.path} value={`page:${p.path}`}>{p.label}</option>)}
      </optgroup>
      {sections.map(([name, list]) => (
        <optgroup key={name} label={name}>
          {list.map(i => <option key={i.id} value={`idea:${i.id}`}>{i.group ? `${i.title} (${i.group})` : i.title}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

/** Text box + link picker. `link` presets the picker (e.g. the page you are on). */
export function AddLabTask({ link = "", compact }: { link?: string; compact?: boolean }) {
  const { create } = useLab();
  const [text, setText] = useState("");
  const [to, setTo] = useState(link);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText("");
    void create("labTasks", { text: t, done: false, doneAt: null, ...toFields(to) });
  };
  return (
    <form onSubmit={submit} className={compact ? "todo-add compact" : "todo-add"}>
      <Plus className="size-3.5 shrink-0 text-muted-foreground" />
      <input value={text} onChange={e => setText(e.target.value)} placeholder={compact ? "Add a task for this page…" : "Add a task… e.g. Do market research"} aria-label="New task" />
      {!compact && <LinkPicker value={to} onChange={setTo} />}
      <button type="submit" disabled={!text.trim()} className="todo-add-btn">Add</button>
    </form>
  );
}

export function LabTodoRow({ t, hideLink }: { t: LabTodo; hideLink?: boolean }) {
  const { data, go, update, archive } = useLab();
  const link = todoLink(t, data.ideaById);
  const pending = t.id.startsWith("pending-");
  return (
    <li className="todo-row">
      <button type="button" className="now-check" disabled={pending} aria-label={`Mark “${t.text}” done`}
        onClick={() => void update("labTasks", t.id, { done: true, doneAt: new Date().toISOString() })}><Check className="size-3" /></button>
      <span className="todo-text">{t.reminder && <Bell className="todo-bell size-3" aria-label="Reminder" />}{t.text}</span>
      {link && !hideLink && (
        <button type="button" className="todo-chip" onClick={() => go(link.path)} title={`Go to ${link.label}`}><Link2 className="size-3" /> {link.label}</button>
      )}
      <button type="button" className="todo-kind" disabled={pending}
        title={t.reminder ? "Make it a task (counts as a task again)" : "Just a reminder: not counted as a task"}
        aria-label={t.reminder ? `Make “${t.text}” a task` : `Mark “${t.text}” as a reminder`}
        onClick={() => void update("labTasks", t.id, { reminder: !t.reminder })}>
        {t.reminder ? <BellOff className="size-3" /> : <Bell className="size-3" />}
      </button>
      <button type="button" className="todo-del" disabled={pending} aria-label={`Delete “${t.text}”`} onClick={() => void archive("labTasks", t.id, t.text)}><X className="size-3" /></button>
    </li>
  );
}

/** A thin strip on any page (or idea workspace) that has to-dos linked to it. */
export function PageTasks() {
  const { route } = useLab();
  const todos = useLabTodos();
  const [adding, setAdding] = useState(false);
  if (route.page === "overview") return null;
  const isIdea = route.page === "idea" && route.id;
  const mine = todos.filter(t => (isIdea ? t.linkIdeaId === route.id : !t.linkIdeaId && t.linkPage === route.page));
  const linkValue = isIdea ? `idea:${route.id}` : linkPages().some(p => p.path === route.page) ? `page:${route.page}` : "";
  if (!linkValue) return null;
  if (mine.length === 0 && !adding) return null;
  return (
    <section className="page-tasks" aria-label="Tasks for this page">
      <div className="page-tasks-head">
        <span>To do here <b>{mine.length}</b></span>
        <button type="button" onClick={() => setAdding(a => !a)}>{adding ? "Done" : "+ Add"}</button>
      </div>
      <ul className="now-list">{mine.map(t => <LabTodoRow key={t.id} t={t} hideLink />)}</ul>
      {adding && <AddLabTask link={linkValue} compact />}
    </section>
  );
}
