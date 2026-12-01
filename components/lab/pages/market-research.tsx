"use client";

import { useMemo, useState } from "react";
import { ExternalLink, Plus, Sparkles, TrendingDown, TrendingUp, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { MarketTrend } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { FORMS } from "../forms";
import { IdeaChips, toggleId, usePickGroups } from "../growth-shared";
import { useLab } from "../store";
import { Empty, PageHeader, RecordDialog, useRecordDialog } from "../ui";

const KINDS = [
  { key: "Growing market", label: "Growing markets", icon: TrendingUp, cls: "kind-growing" },
  { key: "Emerging market", label: "Emerging markets", icon: Sparkles, cls: "kind-emerging" },
  { key: "Trend", label: "Trends", icon: Zap, cls: "kind-trend" },
  { key: "Cooling", label: "Cooling", icon: TrendingDown, cls: "kind-cooling" },
] as const;

// Places worth checking. Each one becomes an entry for you to fill in with what you actually find.
const STARTERS: Array<{ name: string; kind: MarketTrend["kind"]; category: string }> = [
  { name: "Home fragrance & candles", kind: "Growing market", category: "Home goods" },
  { name: "Resale / secondhand fashion", kind: "Growing market", category: "Retail" },
  { name: "AI tools for small businesses", kind: "Emerging market", category: "Software" },
  { name: "Pet products & pet wellness", kind: "Growing market", category: "Consumer" },
  { name: "Refill & low-waste products", kind: "Trend", category: "Consumer" },
  { name: "Short-video shopping (TikTok Shop)", kind: "Trend", category: "Selling channels" },
  { name: "Digital templates & planners", kind: "Trend", category: "Digital products" },
  { name: "Music production tools & sample packs", kind: "Emerging market", category: "Creative" },
];

const RESEARCH_LINKS = [
  { label: "Google Trends", href: "https://trends.google.com/trends/explore?geo=US" },
  { label: "Exploding Topics", href: "https://explodingtopics.com/" },
  { label: "Etsy trend searches", href: "https://www.etsy.com/market/trending_now" },
  { label: "Amazon Best Sellers", href: "https://www.amazon.com/Best-Sellers/zgbs" },
  { label: "TikTok Creative Center", href: "https://ads.tiktok.com/business/creativecenter/inspiration/popular/hashtag/pc/en" },
  { label: "Census retail data", href: "https://www.census.gov/retail/index.html" },
];

export function MarketResearchPage() {
  const { state, create, update, archive } = useLab();
  const groups = usePickGroups();
  const ideaById = useMemo(() => new Map(groups.flatMap(g => g.ideas).map(i => [i.id, i])), [groups]);
  const trends = useMemo(() => (state?.marketTrends ?? []).filter(t => !t.deletedAt)
    .sort((a, b) => (b.relevance ?? 0) - (a.relevance ?? 0) || (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")), [state?.marketTrends]);
  const [kind, setKind] = useState<string>("all");
  const dialog = useRecordDialog<MarketTrend>();
  const [linking, setLinking] = useState<MarketTrend | null>(null);
  const linkingLive = linking ? trends.find(t => t.id === linking.id) ?? linking : null;
  const shown = kind === "all" ? trends : trends.filter(t => t.kind === kind);
  const starters = STARTERS.filter(s => !trends.some(t => t.name.toLowerCase() === s.name.toLowerCase()));

  return (
    <div className="page-theme page-theme-businesses">
      <PageHeader eyebrow="Businesses · Across every idea" title="Market Research"
        description="Growing and emerging markets and the trends moving them, tied to the ideas that could ride them. This narrows down where to put your effort."
        actions={<Button className="rounded-full" onClick={dialog.openNew}><Plus /> Add market or trend</Button>} />

      <div className="growth-summary">
        {KINDS.map(k => (
          <button key={k.key} type="button" className={cn(k.cls, kind === k.key && "is-on")} onClick={() => setKind(kind === k.key ? "all" : k.key)}>
            <span><k.icon className="inline size-3.5" /> {k.label}</span><strong>{trends.filter(t => t.kind === k.key).length}</strong>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <Empty title={kind === "all" ? "No markets yet" : `No ${kind.toLowerCase()} entries`}
          text="Start from one of the topics below, or add a market you have been watching. Fill in the signal with what you actually find." />
      ) : (
        <div className="trend-grid">
          {shown.map(t => {
            const k = KINDS.find(x => x.key === t.kind) ?? KINDS[2];
            return (
              <article key={t.id} className={cn("trend-card", k.cls)}>
                <button type="button" className="trend-main" onClick={() => dialog.openEdit(t)}>
                  <span className="trend-kicker"><k.icon className="size-3.5" /> {t.kind}{t.category ? ` · ${t.category}` : ""}</span>
                  <strong>{t.name}</strong>
                  <span className="trend-signal">{t.signal || "Signal not filled in yet — what did you find?"}</span>
                  {t.notes && <span className="trend-note">{t.notes}</span>}
                </button>
                <div className="trend-foot">
                  <span className="relevance" title="Relevance to you">
                    {[1, 2, 3, 4, 5].map(n => (
                      <button key={n} type="button" aria-label={`Relevance ${n}`} className={cn((t.relevance ?? 0) >= n && "on")}
                        onClick={() => void update("marketTrends", t.id, { relevance: t.relevance === n ? null : n })} />
                    ))}
                  </span>
                  {t.source && <a href={t.source} target="_blank" rel="noreferrer" className="trend-link"><ExternalLink className="size-3" /> Source</a>}
                  <button type="button" className="trend-link" onClick={() => setLinking(t)}>
                    {(t.ideaIds ?? []).length ? (t.ideaIds ?? []).map(id => ideaById.get(id)?.title).filter(Boolean).slice(0, 2).join(", ") + ((t.ideaIds ?? []).length > 2 ? ` +${(t.ideaIds ?? []).length - 2}` : "") : "+ Link ideas"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {starters.length > 0 && (
        <section className="growth-family">
          <h3 className="group-title">Topics to look into</h3>
          <p className="text-sm text-muted-foreground mb-3">Tap one to add it, then fill in what the data shows.</p>
          <div className="chip-row">
            {starters.map(s => (
              <button key={s.name} type="button" className="pick-chip" onClick={() => void create("marketTrends", { ...s, relevance: null })}>
                <Plus className="size-3" /> {s.name}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="growth-family">
        <h3 className="group-title">Where to look</h3>
        <div className="chip-row">
          {RESEARCH_LINKS.map(l => <a key={l.href} href={l.href} target="_blank" rel="noreferrer" className="pick-chip"><ExternalLink className="size-3" /> {l.label}</a>)}
        </div>
      </section>

      <RecordDialog open={dialog.isOpen} onOpenChange={o => { if (!o) dialog.close(); }}
        title={dialog.record ? "Edit market" : "Add a market or trend"} description="Site-only; it does not go to the Sheets."
        fields={FORMS.marketTrends}
        initial={dialog.record ?? { kind: kind === "all" ? "Growing market" : kind }}
        onSubmit={values => (dialog.record ? update("marketTrends", dialog.record.id, values) : create("marketTrends", values))}
        onDelete={dialog.record ? () => void archive("marketTrends", (dialog.record as MarketTrend).id, (dialog.record as MarketTrend).name) : undefined} />

      {linkingLive && (
        <RecordLinkDialog title={`Ideas that could ride “${linkingLive.name}”`} onClose={() => setLinking(null)}>
          <IdeaChips groups={groups} selected={linkingLive.ideaIds ?? []}
            onToggle={id => void update("marketTrends", linkingLive.id, { ideaIds: toggleId(linkingLive.ideaIds, id) })} />
        </RecordLinkDialog>
      )}
    </div>
  );
}


function RecordLinkDialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="record-dialog">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
