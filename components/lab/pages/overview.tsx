"use client";

import { useMemo } from "react";
import { ArrowUpRight, Check, FlaskConical, HelpCircle, History, ListChecks } from "lucide-react";
import {
  relativeTime, shortDate, type Idea,
} from "@/lib/domain";
import { HEALTH_LABEL, SyncDot, useSyncHealth } from "../shell";
import { AddLabTask, LabTodoRow, useLabTodos } from "../lab-tasks";
import { useLab } from "../store";
import { PageHeader, StatusPill } from "../ui";

const ADVANCED = new Set(["Build", "Launch", "Scale"]);

export function OverviewPage() {
  const { data, state, go, update } = useLab();
  const health = useSyncHealth();
  const todos = useLabTodos();
  const ideas = data.ideas;

  // Open tasks across every idea and investment, oldest first.
  const tasks = useMemo(() => {
    const rows: Array<{ kind: "ideas" | "investments"; itemId: string; itemTitle: string; taskId: string; text: string; createdAt: string; tasks: NonNullable<Idea["tasks"]> }> = [];
    for (const i of ideas) for (const t of i.tasks ?? []) if (!t.done) rows.push({ kind: "ideas", itemId: i.id, itemTitle: i.title, taskId: t.id, text: t.text, createdAt: t.createdAt, tasks: i.tasks ?? [] });
    for (const o of state?.investments ?? []) if (!o.deletedAt) for (const t of o.tasks ?? []) if (!t.done) rows.push({ kind: "investments", itemId: o.id, itemTitle: o.name, taskId: t.id, text: t.text, createdAt: t.createdAt, tasks: o.tasks ?? [] });
    return rows.sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  }, [ideas, state?.investments]);

  // Questions worth answering next: untested assumptions, gaps on active work, decisions coming due.
  const questions = useMemo(() => {
    const out: Array<{ key: string; text: string; idea?: Idea; go: string; tone: string }> = [];
    const important = ideas.filter(i => i.active || ADVANCED.has(i.stage) || /building|shortlist|testing/i.test(i.status));
    for (const e of (state?.experiments ?? []).filter(x => x.decisionDate && /running|planned/i.test(x.status))
      .sort((x, y) => String(x.decisionDate).localeCompare(String(y.decisionDate))).slice(0, 3)) {
      out.push({ key: `e${e.id}`, text: `Decide on “${e.name || e.ideaLabel}” by ${shortDate(e.decisionDate)}`, idea: e.ideaId ? data.ideaById.get(e.ideaId) : undefined, go: e.ideaId ? `idea/${e.ideaId}/experiments` : "experiments", tone: "due" });
    }
    const asked = new Set<string>();
    for (const i of important) {
      const ask = (key: string, text: string) => { if (!asked.has(i.id)) { asked.add(i.id); out.push({ key, text, idea: i, go: `idea/${i.id}`, tone: "gap" }); } };
      if (!(i.tasks ?? []).some(t => !t.done)) ask(`n${i.id}`, "What is the next step?");
      if (i.startupLow === null && i.startupHigh === null) ask(`s${i.id}`, "What will it cost to start?");
      if (i.monthlyLow === null && i.monthlyHigh === null) ask(`m${i.id}`, "What could it earn a month?");
    }
    // Then one untested assumption per important idea.
    const importantIds = new Set(important.map(i => i.id));
    const assumed = new Set<string>();
    for (const a of (state?.assumptions ?? []).filter(x => /unknown|researching/i.test(x.status) && importantIds.has(x.ideaId))) {
      if (assumed.has(a.ideaId)) continue;
      assumed.add(a.ideaId);
      const idea = data.ideaById.get(a.ideaId);
      const text = a.assumption.trim().replace(/[.?!]+$/, "");
      out.push({ key: `a${a.id}`, text: `Still unproven: ${text.charAt(0).toLowerCase()}${text.slice(1)}`, idea, go: `idea/${a.ideaId}/research`, tone: "assume" });
    }
    return out.slice(0, 12);
  }, [ideas, state?.experiments, state?.assumptions, data.ideaById]);

  const completeTask = (row: (typeof tasks)[number]) => {
    const at = new Date().toISOString();
    void update(row.kind, row.itemId, { tasks: row.tasks.map(t => (t.id === row.taskId ? { ...t, done: true, doneAt: at } : t)) });
  };

  const recent = useMemo(() => [...ideas].sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1)).slice(0, 6), [ideas]);
  const activity = (state?.history ?? []).filter(h => h.entityType !== "system").slice(0, 5);
  const experiments = state?.experiments ?? [];
  const running = experiments.filter(e => e.status === "Running");
  const planned = experiments.filter(e => e.status === "Planned");
  const nextDecision = [...running, ...planned].filter(e => e.decisionDate).sort((a, b) => String(a.decisionDate).localeCompare(String(b.decisionDate)))[0];

  return (
    <>
      <PageHeader
        eyebrow="Your Opportunity Ecosystem"
        title="One place to see what matters now."
        description="Ideas can overlap without getting lost. Start with the whole picture, then move into the workspace that matches what you need to do next."
        actions={
          <button type="button" className="sync-chip" onClick={() => go("sync")}>
            <SyncDot health={health} /> {HEALTH_LABEL[health]}
            {state?.sync.lastSuccessAt && <span className="text-muted-foreground">· {relativeTime(state.sync.lastSuccessAt)}</span>}
          </button>
        }
      />

      <section className="now-board" aria-label="What needs you">
        <div className="now-col">
          <p className="eyebrow flex items-center gap-2"><ListChecks className="size-3.5" /> Tasks</p>
          <h2 className="section-title">To do</h2>
          <AddLabTask />
          {todos.some(t => !t.reminder) && <ul className="now-list">{todos.filter(t => !t.reminder).map(t => <LabTodoRow key={t.id} t={t} />)}</ul>}
          {todos.some(t => t.reminder) && <>
            <p className="todo-sub">Reminders <b>{todos.filter(t => t.reminder).length}</b> <span>not counted as tasks</span></p>
            <ul className="now-list is-reminders">{todos.filter(t => t.reminder).map(t => <LabTodoRow key={t.id} t={t} />)}</ul>
          </>}
          {tasks.length === 0 ? (todos.length === 0 && <p className="now-empty">No open tasks. Add one above, or from any idea's workspace.</p>) : (
            <ul className="now-list">
              {tasks.slice(0, 12).map(t => (
                <li key={t.taskId}>
                  <button type="button" className="now-check" aria-label={`Mark “${t.text}” done`} onClick={() => completeTask(t)}><Check className="size-3" /></button>
                  <button type="button" className="now-text" onClick={() => go(t.kind === "ideas" ? `idea/${t.itemId}` : `investment/${t.itemId}`)}>
                    <span>{t.text}</span><small>{t.itemTitle}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {tasks.length > 12 && <p className="now-more">+{tasks.length - 12} more in their workspaces</p>}
        </div>
        <div className="now-col">
          <p className="eyebrow flex items-center gap-2"><HelpCircle className="size-3.5" /> Open questions</p>
          <h2 className="section-title">Worth answering</h2>
          {questions.length === 0 ? <p className="now-empty">Nothing open. Mark an idea Active to get its questions here.</p> : (
            <ul className="now-list">
              {questions.map(q => (
                <li key={q.key} className={`q-${q.tone}`}>
                  <span className="now-dot" aria-hidden />
                  <button type="button" className="now-text" onClick={() => go(q.go)}>
                    <span>{q.text}</span>{q.idea && <small>{q.idea.title}</small>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="overview-lower">
        <div>
          <div className="mb-4 flex items-end justify-between">
            <div>
              <p className="eyebrow">Recently Updated</p>
              <h2 className="section-title">Where You Left Off</h2>
            </div>
          </div>
          <div className="grid gap-2.5">
            {recent.map(i => (
              <button key={i.id} type="button" onClick={() => go(`idea/${i.id}`)} className="idea-row">
                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-semibold">{i.title}</h3>
                  <p className="mt-0.5 truncate text-sm text-muted-foreground">{i.horizon} · {i.category || i.opportunityType}</p>
                </div>
                <span className="hidden text-xs text-muted-foreground sm:block">{relativeTime(i.updatedAt)}</span>
                <StatusPill status={i.status} />
                <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
          {activity.length > 0 && (
            <div className="activity-list">
              <p className="eyebrow flex items-center gap-2"><History className="size-3.5" /> Recent Changes</p>
              <ul>
                {activity.map(h => (
                  <li key={h.id}>
                    <button type="button" onClick={() => h.ideaId && go(`idea/${h.ideaId}`)} disabled={!h.ideaId}>
                      <span className="truncate">{h.ideaId ? `${data.ideaById.get(h.ideaId)?.title ?? "Idea"} — ` : ""}{h.summary}</span>
                      <span className="shrink-0 text-muted-foreground">{relativeTime(h.at)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <aside className="focus-panel">
          <div className="flex justify-between">
            <span className="eyebrow text-white/55">Experiment Pulse</span>
            <FlaskConical className="size-5 text-[#f6bd60]" />
          </div>
          {nextDecision ? (
            <div className="mt-7 border-t border-white/12 pt-5">
              <p className="text-xs uppercase tracking-[.14em] text-white/50">Next Decision · {shortDate(nextDecision.decisionDate)}</p>
              <p className="mt-2 font-medium">{nextDecision.name || nextDecision.ideaLabel}</p>
              <p className="mt-1 text-sm leading-6 text-white/60">{nextDecision.hypothesis}</p>
            </div>
          ) : (
            <p className="mt-7 border-t border-white/12 pt-5 text-sm leading-6 text-white/60">No decisions scheduled. Give your strongest idea a bounded test.</p>
          )}
          <button type="button" onClick={() => go("experiments")} className="focus-link">Open Experiments <ArrowUpRight className="size-4" /></button>
        </aside>
      </section>
    </>
  );
}
