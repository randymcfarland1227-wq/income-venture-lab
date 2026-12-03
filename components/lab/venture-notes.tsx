"use client";

/**
 * Notes / Path to achieve for an idea, shared with Life Hub.
 *
 * The text is kept in `idea.details.achievementSteps` (Apps Script) and in the Worker row `<idea>/m/card`
 * that Life Hub's venture project card reads and writes (lib/venture-lists.ts). The newest row wins: when
 * Life Hub changed it, the row's text shows here and is copied back into the idea. The same row carries
 * `noRing`: a running business hides the % ring on its Life Hub card.
 */
import { useCallback, useEffect, useState } from "react";
import { NotebookPen } from "lucide-react";
import type { Idea } from "@/lib/domain";
import { DEFAULT_ACHIEVEMENT_STEPS } from "@/lib/domain";
import { fetchRows, lifeHubKey, metaKey, pushRows, type MetaRow } from "@/lib/venture-lists";
import { Editable } from "./ui";
import { useIdeaSave } from "./workspace/common";

export function VentureNotes({ idea }: { idea: Idea }) {
  const save = useIdeaSave(idea);
  const [linked] = useState(() => Boolean(lifeHubKey()));
  const [meta, setMeta] = useState<MetaRow | null>(null);
  const local = String(idea.details.achievementSteps ?? "");
  const text = meta?.notes ?? local;

  const send = useCallback(async (patch: Partial<MetaRow>) => {
    const row: MetaRow = { t: "meta", p: idea.id, id: "card", notes: text, ...(meta?.noRing ? { noRing: true } : {}), ...patch, at: new Date().toISOString() };
    if (!row.noRing) delete row.noRing;
    setMeta(row);
    try {
      const rows = await pushRows({ [metaKey(idea.id)]: row });
      const got = rows[metaKey(idea.id)];
      if (got?.t === "meta") setMeta(got);
    } catch { /* stays local until the next save */ }
  }, [idea.id, meta?.noRing, text]);

  // Load the shared row; first time, send the text already here so Life Hub gets it.
  useEffect(() => {
    if (!linked) return;
    let alive = true;
    const pull = async () => {
      try {
        const rows = await fetchRows();
        if (!alive) return;
        const row = rows[metaKey(idea.id)];
        if (row?.t === "meta") {
          setMeta(row);
          if ((row.notes ?? "") !== local) void save.detail("achievementSteps")(row.notes ?? "");
        } else if (local.trim()) {
          const first: MetaRow = { t: "meta", p: idea.id, id: "card", notes: local, at: new Date().toISOString() };
          setMeta(first);
          void pushRows({ [metaKey(idea.id)]: first }).catch(() => undefined);
        }
      } catch { /* offline: show the idea's own text */ }
    };
    void pull();
    const onShow = () => { if (document.visibilityState === "visible") void pull(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { alive = false; document.removeEventListener("visibilitychange", onShow); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idea.id, linked]);

  const onSave = (value: string | number | null) => {
    const v = value === null ? "" : String(value);
    if (linked) void send({ notes: v });
    return save.detail("achievementSteps")(v);
  };

  return (
    <section className="ws-card span-2 vl-notes">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Notes / Path to achieve</p>
          <h2 className="panel-title mt-2 flex items-center gap-2"><NotebookPen className="size-5" aria-hidden /> Notes and the path to make this real</h2>
        </div>
        {linked && (
          <label className="vl-ring-toggle" title="A running business shows “Running” instead of a % ring on its Life Hub card">
            <input type="checkbox" checked={!meta?.noRing} onChange={e => void send({ noRing: !e.target.checked })} />
            <span>Show % progress in Life Hub</span>
          </label>
        )}
      </div>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
        Anything you want to remember, plus the steps. {linked ? "Shows as Notes on this card in Life Hub, and edits there come back here." : ""}
      </p>
      <div className="detail-field mt-4">
        <Editable
          label="Notes / Path to achieve"
          hideLabel
          type="textarea"
          value={text}
          placeholder={DEFAULT_ACHIEVEMENT_STEPS}
          onSave={onSave}
          display={text.trim() ? <div className="whitespace-pre-wrap text-sm">{text}</div> : undefined}
        />
      </div>
    </section>
  );
}
