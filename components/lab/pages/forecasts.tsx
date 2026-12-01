"use client";

import { useEffect, useMemo, useState } from "react";
import { Copy, Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { money, type Forecast, type ForecastInputs, type Idea } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { usePickGroups } from "../growth-shared";
import { useLab } from "../store";
import { PageHeader } from "../ui";

const BLANK: ForecastInputs = { months: 12, price: 30, unitsStart: 20, growthPct: 10, unitCost: 10, feesPct: 5, fixedMonthly: 50, marketingMonthly: 100, startup: 500 };

const FIELDS: Array<{ key: keyof ForecastInputs; label: string; prefix?: string; suffix?: string; hint: string }> = [
  { key: "price", label: "Price per sale", prefix: "$", hint: "Average order or monthly fee" },
  { key: "unitsStart", label: "Sales in month 1", hint: "Orders, clients or subscribers" },
  { key: "growthPct", label: "Monthly growth", suffix: "%", hint: "How much sales grow each month" },
  { key: "unitCost", label: "Cost per sale", prefix: "$", hint: "Materials, packaging, shipping you pay" },
  { key: "feesPct", label: "Fees", suffix: "%", hint: "Payment / marketplace fees on revenue" },
  { key: "fixedMonthly", label: "Fixed costs / mo", prefix: "$", hint: "Software, rent, subscriptions" },
  { key: "marketingMonthly", label: "Marketing / mo", prefix: "$", hint: "Ads, booths, creators" },
  { key: "startup", label: "Startup cost", prefix: "$", hint: "One-time spend before selling" },
  { key: "months", label: "Months to forecast", hint: "6 to 36" },
];

type Month = { m: number; units: number; revenue: number; costs: number; profit: number; cumulative: number };

export function runForecast(f: ForecastInputs): Month[] {
  const out: Month[] = [];
  let cumulative = -(f.startup || 0);
  const months = Math.min(36, Math.max(1, Math.round(f.months || 12)));
  for (let m = 1; m <= months; m++) {
    const units = (f.unitsStart || 0) * Math.pow(1 + (f.growthPct || 0) / 100, m - 1);
    const revenue = units * (f.price || 0);
    const costs = units * (f.unitCost || 0) + revenue * (f.feesPct || 0) / 100 + (f.fixedMonthly || 0) + (f.marketingMonthly || 0);
    const profit = revenue - costs;
    cumulative += profit;
    out.push({ m, units, revenue, costs, profit, cumulative });
  }
  return out;
}

export function summarize(f: ForecastInputs) {
  const rows = runForecast(f);
  const revenue = rows.reduce((a, r) => a + r.revenue, 0);
  const profit = rows.reduce((a, r) => a + r.profit, 0);
  const breakEven = rows.find(r => r.cumulative >= 0)?.m ?? null;
  const last = rows[rows.length - 1];
  return { rows, revenue, profit, margin: revenue ? profit / revenue : 0, breakEven, endMonthly: last?.profit ?? 0, net: last?.cumulative ?? 0,
    roi: f.startup ? (last?.cumulative ?? 0) / f.startup : null };
}

/** Starting numbers from the idea's own Financial model, else its sheet ranges. */
function seedFrom(idea: Idea | undefined, model: { unitPrice?: number | null; variableCostPerUnit?: number | null; variableCostPct?: number | null; fixedMonthly?: number | null; startupCost?: number | null; scenarios?: Record<string, { units: number | null }> } | undefined): ForecastInputs {
  const base = { ...BLANK };
  if (!idea) return base;
  if (model?.unitPrice) base.price = model.unitPrice;
  if (model?.variableCostPerUnit) base.unitCost = model.variableCostPerUnit;
  if (model?.variableCostPct) base.feesPct = model.variableCostPct;
  if (model?.fixedMonthly) base.fixedMonthly = model.fixedMonthly;
  const units = model?.scenarios?.conservative?.units ?? model?.scenarios?.base?.units;
  if (units) base.unitsStart = units;
  const startup = model?.startupCost ?? idea.startupHigh ?? idea.startupLow;
  if (startup !== null && startup !== undefined) base.startup = startup;
  if (!model?.unitPrice && idea.monthlyLow) base.unitsStart = Math.max(1, Math.round(idea.monthlyLow / base.price));
  if (idea.monthlyCost) base.fixedMonthly = idea.monthlyCost;
  return base;
}

export function ForecastsPage() {
  const { state, data, create, update, archive } = useLab();
  const groups = usePickGroups();
  const saved = useMemo(() => (state?.forecasts ?? []).filter(f => !f.deletedAt), [state?.forecasts]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = saved.find(f => f.id === selectedId) ?? null;
  const [ideaId, setIdeaId] = useState<string>("");
  const [name, setName] = useState("");
  const [inputs, setInputs] = useState<ForecastInputs>(BLANK);
  const [showTable, setShowTable] = useState(false);

  useEffect(() => {
    if (selected) { setIdeaId(selected.ideaId ?? ""); setName(selected.name); setInputs({ ...BLANK, ...selected.inputs }); }
  }, [selected]);

  const pickIdea = (id: string) => {
    setIdeaId(id);
    setSelectedId(null);
    const idea = data.ideaById.get(id);
    const model = state?.financials.find(f => f.ideaId === id);
    setInputs(seedFrom(idea, model as Parameters<typeof seedFrom>[1]));
    setName(idea ? `${idea.title} · base case` : "");
  };

  const result = useMemo(() => summarize(inputs), [inputs]);
  const dirty = !selected || JSON.stringify({ ...BLANK, ...selected.inputs }) !== JSON.stringify(inputs) || selected.name !== name || (selected.ideaId ?? "") !== ideaId;

  const saveIt = async (asNew = false) => {
    const body = { name: name || "Untitled forecast", ideaId: ideaId || null, inputs };
    if (selected && !asNew) await update("forecasts", selected.id, body);
    else { const id = await create("forecasts", asNew ? { ...body, name: `${body.name} (copy)` } : body); if (id) setSelectedId(id); }
  };

  const maxAbs = Math.max(1, ...result.rows.map(r => Math.max(Math.abs(r.profit), Math.abs(r.cumulative))));

  return (
    <div className="page-theme page-theme-businesses">
      <PageHeader eyebrow="Businesses · Across every idea" title="Forecasts"
        description="Pick any active business, business or brand idea, product, or opportunity and see what it could earn: monthly profit, break-even, and return on what you put in."
        actions={<Button className="rounded-full" variant="outline" onClick={() => { setSelectedId(null); setIdeaId(""); setName(""); setInputs(BLANK); }}><Plus /> New forecast</Button>} />

      {saved.length > 0 && (
        <div className="table-wrap mb-6">
          <table className="lab-table compact">
            <thead><tr><th>Saved forecast</th><th>Idea</th><th className="num">Revenue</th><th className="num">Profit</th><th className="num">Break-even</th><th className="num">Return on startup</th><th /></tr></thead>
            <tbody>
              {saved.map(f => {
                const s = summarize({ ...BLANK, ...f.inputs });
                return (
                  <tr key={f.id} className={cn(f.id === selectedId && "is-selected")} onClick={() => setSelectedId(f.id)} tabIndex={0}
                    onKeyDown={e => { if (e.key === "Enter") setSelectedId(f.id); }}>
                    <td className="font-medium">{f.name}</td>
                    <td>{f.ideaId ? data.ideaById.get(f.ideaId)?.title ?? "—" : "—"}</td>
                    <td className="num">{money(s.revenue)} <span className="text-muted-foreground">/{f.inputs.months}mo</span></td>
                    <td className={cn("num", s.profit < 0 && "neg")}>{money(s.profit)}</td>
                    <td className="num">{s.breakEven ? `Month ${s.breakEven}` : "Not yet"}</td>
                    <td className="num">{s.roi === null ? "—" : `${Math.round(s.roi * 100)}%`}</td>
                    <td className="num">
                      <button type="button" className="icon-btn" aria-label="Delete forecast" title="Delete"
                        onClick={e => { e.stopPropagation(); if (f.id === selectedId) setSelectedId(null); void archive("forecasts", f.id, f.name); }}><Trash2 className="size-3.5" /></button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="forecast-layout">
        <section className="forecast-inputs">
          <label className="growth-select wide">Forecast for
            <select value={ideaId} onChange={e => pickIdea(e.target.value)}>
              <option value="">Pick an idea or business…</option>
              {groups.map(g => <optgroup key={g.key} label={g.label}>{g.ideas.map(i => <option key={i.id} value={i.id}>{i.title}</option>)}</optgroup>)}
            </select>
          </label>
          <label className="growth-select wide">Name
            <input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Candles · base case" />
          </label>
          <div className="forecast-fields">
            {FIELDS.map(f => (
              <label key={f.key} className="forecast-field" title={f.hint}>
                <span>{f.label}</span>
                <span className="forecast-input">
                  {f.prefix && <em>{f.prefix}</em>}
                  <input type="number" inputMode="decimal" value={Number.isFinite(inputs[f.key]) ? inputs[f.key] : 0}
                    onChange={e => setInputs(prev => ({ ...prev, [f.key]: e.target.value === "" ? 0 : Number(e.target.value) }))} />
                  {f.suffix && <em>{f.suffix}</em>}
                </span>
                <small>{f.hint}</small>
              </label>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button className="rounded-full" onClick={() => void saveIt()} disabled={!dirty}><Save /> {selected ? "Save changes" : "Save forecast"}</Button>
            {selected && <Button className="rounded-full" variant="outline" onClick={() => void saveIt(true)}><Copy /> Save as copy</Button>}
          </div>
          <p className="text-xs text-muted-foreground">Starting numbers come from the idea's Financials tab when it has one, otherwise its startup and earning ranges. Change any of them; nothing here edits the idea.</p>
        </section>

        <section className="forecast-results">
          <div className="growth-summary">
            <div><span>Revenue · {result.rows.length} mo</span><strong>{money(result.revenue)}</strong></div>
            <div className={cn(result.profit < 0 && "neg")}><span>Profit · {result.rows.length} mo</span><strong>{money(result.profit)}</strong></div>
            <div><span>Break-even</span><strong>{result.breakEven ? `Month ${result.breakEven}` : "Not in range"}</strong></div>
            <div><span>Profit in last month</span><strong>{money(result.endMonthly)}</strong></div>
            <div><span>Margin</span><strong>{Math.round(result.margin * 100)}%</strong></div>
            <div><span>Return on startup</span><strong>{result.roi === null ? "—" : `${Math.round(result.roi * 100)}%`}</strong></div>
          </div>

          <figure className="forecast-chart" aria-label="Monthly profit and running total">
            <svg viewBox={`0 0 ${result.rows.length * 24} 160`} preserveAspectRatio="none" role="img">
              <line x1="0" x2={result.rows.length * 24} y1="80" y2="80" className="axis" />
              {result.rows.map((r, i) => {
                const h = (Math.abs(r.profit) / maxAbs) * 76;
                return <rect key={r.m} x={i * 24 + 5} width="14" y={r.profit >= 0 ? 80 - h : 80} height={Math.max(1, h)} className={r.profit >= 0 ? "bar-pos" : "bar-neg"} rx="2"><title>{`Month ${r.m}: ${money(r.profit)} profit`}</title></rect>;
              })}
              <polyline fill="none" className="cum-line" points={result.rows.map((r, i) => `${i * 24 + 12},${80 - (r.cumulative / maxAbs) * 76}`).join(" ")} />
            </svg>
            <figcaption><span className="key bar-pos" /> Monthly profit <span className="key bar-neg" /> Loss <span className="key cum-line" /> Running total after startup cost</figcaption>
          </figure>

          <button type="button" className="sidebar-link mt-2" onClick={() => setShowTable(v => !v)}>{showTable ? "Hide" : "Show"} month by month</button>
          {showTable && (
            <div className="table-wrap mt-2">
              <table className="lab-table compact">
                <thead><tr><th>Month</th><th className="num">Sales</th><th className="num">Revenue</th><th className="num">Costs</th><th className="num">Profit</th><th className="num">Running total</th></tr></thead>
                <tbody>{result.rows.map(r => (
                  <tr key={r.m}><td>{r.m}</td><td className="num">{Math.round(r.units)}</td><td className="num">{money(r.revenue)}</td><td className="num">{money(r.costs)}</td>
                    <td className={cn("num", r.profit < 0 && "neg")}>{money(r.profit)}</td><td className={cn("num", r.cumulative < 0 && "neg")}>{money(r.cumulative)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export type { Forecast };
