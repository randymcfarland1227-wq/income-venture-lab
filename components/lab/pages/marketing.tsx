"use client";

import { useMemo, useRef, useState } from "react";
import {
  AtSign, BadgeDollarSign, Clapperboard, Handshake, Mail, Megaphone, MousePointerClick, Newspaper, Plus, Search, ShoppingBag,
  Store, Users, type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { money, type Idea, type MarketingRouteRecord } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { FORMS } from "../forms";
import { IdeaChips, toggleId, usePickGroups } from "../growth-shared";
import { useLab } from "../store";
import { Editable, PageHeader, RecordDialog, useRecordDialog } from "../ui";

type Family = "Social" | "Paid" | "Owned" | "Partners" | "Selling places" | "In person";

type Route = {
  key: string; name: string; family: Family; icon: LucideIcon; what: string;
  cost: string; roi: string; time: string; effort: "Low" | "Medium" | "High";
  bestFor: string; fits: RegExp; start: string[];
};

// Rough guides for planning, not quotes. Your own spend and return replace them once you track a route.
const ROUTES: Route[] = [
  { key: "social-organic", name: "Organic social", family: "Social", icon: AtSign,
    what: "Posting to Instagram, Facebook, Pinterest or LinkedIn without paying for reach.",
    cost: "$0 cash · 3–6 hrs/week", roi: "High if it lands, but slow and uneven", time: "2–6 months to build momentum", effort: "High",
    bestFor: "Visual products, personal brands, local businesses", fits: /consumer|ecommerce|content|brand|candle|creative|local|service/i,
    start: ["Pick one platform where your buyer already scrolls", "Post 3× a week for 6 weeks before judging it", "Track profile visits → site clicks → sales"] },
  { key: "short-video", name: "Short-form video", family: "Social", icon: Clapperboard,
    what: "TikTok, Reels and Shorts: process videos, before/after, behind the scenes.",
    cost: "$0–$50/mo for tools · 4–8 hrs/week", roi: "Best upside of any free route; one video can carry a month", time: "Weeks to months", effort: "High",
    bestFor: "Products with a visible process or transformation", fits: /consumer|ecommerce|content|candle|product|creative|resale/i,
    start: ["Film the making-of, not the ad", "Batch 5 videos in one sitting", "Keep hooks under 2 seconds"] },
  { key: "influencer", name: "Influencers & UGC", family: "Social", icon: Users,
    what: "Paying or gifting creators to show your product, or buying user-style videos for ads.",
    cost: "$50–$500 per micro-creator post; gifting = product cost", roi: "2–5× on good fits; many posts return nothing", time: "Days after posting", effort: "Medium",
    bestFor: "Physical products under $60, beauty, home, pets", fits: /consumer|ecommerce|candle|product|brand/i,
    start: ["Find 10 creators with 5k–50k followers in your niche", "Gift first, pay for the ones whose audience buys", "Give each a code to track sales"] },
  { key: "paid-social", name: "Paid social ads", family: "Paid", icon: Megaphone,
    what: "Meta (Facebook/Instagram), TikTok or Pinterest ads.",
    cost: "Test with $10–$30/day; plan $300–$900 for a first test", roi: "Aim for 2× return on ad spend just to break even after product cost", time: "Results in days; learning takes 2–4 weeks", effort: "Medium",
    bestFor: "Products with 50%+ margins and a proven organic post", fits: /consumer|ecommerce|candle|product|digital|brand/i,
    start: ["Only boost what already worked organically", "Set a hard test budget and stop date", "Judge on cost per purchase, not likes"] },
  { key: "search-ads", name: "Search ads", family: "Paid", icon: MousePointerClick,
    what: "Google or Bing ads shown when people search for what you sell.",
    cost: "$1–$5+ per click; $300+ to learn anything", roi: "Strong for high-intent searches and services", time: "Immediate traffic", effort: "Medium",
    bestFor: "Services, local businesses, software, high-ticket items", fits: /service|software|technology|local|freelance|consult|agency/i,
    start: ["Bid on exact phrases buyers type", "Send clicks to one focused page", "Add negative keywords weekly"] },
  { key: "seo", name: "SEO & content", family: "Owned", icon: Search,
    what: "Blog posts, guides and product pages that rank in Google over time.",
    cost: "$0 cash · 2–5 hrs per article (or $50–$200 to hire)", roi: "Compounds: traffic keeps coming for years", time: "3–12 months", effort: "High",
    bestFor: "Digital products, software, affiliate sites, anything people research before buying", fits: /digital|software|content|technology|affiliate|ecommerce|passive/i,
    start: ["List 20 questions your buyer googles", "Answer one per week, better than page one", "Link each to the product it fits"] },
  { key: "email", name: "Email & SMS list", family: "Owned", icon: Mail,
    what: "Newsletter, welcome series and launch emails to people who opted in.",
    cost: "Free up to ~500–1,000 contacts, then $15–$50/mo", roi: "Usually the best return per dollar; often $30+ per $1", time: "Pays from the first launch once the list exists", effort: "Low",
    bestFor: "Every business with repeat buyers or launches", fits: /.*/,
    start: ["Add a signup with a reason to join (discount, early access)", "Write a 3-email welcome series", "Email at least twice a month"] },
  { key: "pr", name: "PR & features", family: "Owned", icon: Newspaper,
    what: "Gift guides, local news, podcasts, blogs and roundups.",
    cost: "$0 if you pitch yourself; agencies $1k+/mo", roi: "Spiky; a gift-guide feature can sell out a batch", time: "Pitch 2–4 months ahead of holidays", effort: "Medium",
    bestFor: "Giftable products, founders with a story, local businesses", fits: /consumer|candle|brand|local|product/i,
    start: ["Make a one-page press kit with photos", "Pitch holiday gift guides by September", "Pitch local outlets with a local angle"] },
  { key: "affiliates", name: "Affiliates & partnerships", family: "Partners", icon: Handshake,
    what: "Other people or shops sell for you for a cut; co-branded drops; wholesale.",
    cost: "10–30% commission, or wholesale at ~50% of retail", roi: "You only pay on sales, so risk is low", time: "1–3 months to recruit partners", effort: "Medium",
    bestFor: "Digital products, software, physical products with room for a wholesale price", fits: /digital|software|consumer|candle|product|ecommerce/i,
    start: ["Offer partners a code and a simple payout", "Approach 5 shops that fit your look for wholesale", "Try one co-branded collab"] },
  { key: "referrals", name: "Referrals & word of mouth", family: "Partners", icon: BadgeDollarSign,
    what: "Rewarding customers for bringing friends; reviews and testimonials.",
    cost: "A discount or freebie per referral", roi: "Cheapest new customers you can get", time: "Grows with your customer base", effort: "Low",
    bestFor: "Services, subscriptions, local businesses, anything people talk about", fits: /service|local|subscription|consult|freelance|candle|consumer/i,
    start: ["Ask every happy buyer for a review", "Give a 'give $10, get $10' code", "Show reviews on every product page"] },
  { key: "marketplaces", name: "Marketplaces", family: "Selling places", icon: ShoppingBag,
    what: "Etsy, Amazon, eBay, Poshmark, Gumroad, app stores: they bring buyers, you pay fees.",
    cost: "Listing + 6–15% fees; optional on-site ads", roi: "Fast first sales; fees cap margin", time: "Days to first sale", effort: "Low",
    bestFor: "Handmade, resale, digital downloads, apps", fits: /ecommerce|resale|consumer|candle|digital|product|reselling/i,
    start: ["List where your buyer already searches", "Use the exact words buyers search in titles", "Move repeat buyers to your own list"] },
  { key: "in-person", name: "Markets, pop-ups & events", family: "In person", icon: Store,
    what: "Farmers and craft markets, pop-ups, trade shows, local networking.",
    cost: "$25–$250 per booth day plus display setup", roi: "Cash on the day plus email signups and feedback", time: "Immediate", effort: "High",
    bestFor: "Physical products people want to smell, touch or try; local services", fits: /candle|consumer|local|product|food|service/i,
    start: ["Start with one market a month", "Bring a signup sheet or QR code", "Track sales per hour against the booth fee"] },
];

const FAMILIES: Family[] = ["Social", "Paid", "Owned", "Partners", "Selling places", "In person"];
const STATUSES = ["Using", "Testing", "Considering", "Not for now"] as const;

export function MarketingPage() {
  const { state, create, update, archive } = useLab();
  const groups = usePickGroups();
  const allIdeas = useMemo(() => groups.flatMap(g => g.ideas), [groups]);
  const businessIdeas = useMemo(() => groups.filter(g => g.key !== "opps").flatMap(g => g.ideas), [groups]);
  const records = useMemo(() => (state?.marketingRoutes ?? []).filter(r => !r.deletedAt), [state?.marketingRoutes]);
  const byKey = useMemo(() => new Map(records.map(r => [r.routeKey, r])), [records]);
  const custom = records.filter(r => !ROUTES.some(x => x.key === r.routeKey));
  const [focus, setFocus] = useState<string>("");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const addDialog = useRecordDialog<MarketingRouteRecord>();

  const fitsFor = (route: Route) => businessIdeas.filter(i => route.fits.test(`${i.opportunityType} ${i.category} ${i.title}`));
  const focusIdea = allIdeas.find(i => i.id === focus);
  const linkedOrFits = (route: Route, idea: Idea) => (byKey.get(route.key)?.ideaIds ?? []).includes(idea.id) || route.fits.test(`${idea.opportunityType} ${idea.category} ${idea.title}`);

  const tracked = records.filter(r => r.status === "Using" || r.status === "Testing");
  const spend = tracked.reduce((a, r) => a + (r.monthlySpend ?? 0), 0);
  const back = tracked.reduce((a, r) => a + (r.monthlyReturn ?? 0), 0);

  /** Saves a field on a route, creating its record the first time. */
  const creating = useRef(new Map<string, Promise<string | null>>());
  const saveField = async (routeKey: string, data: Partial<MarketingRouteRecord>) => {
    const pending = creating.current.get(routeKey);
    const id = byKey.get(routeKey)?.id ?? (pending ? await pending : null);
    if (id) return update("marketingRoutes", id, data);
    const made = create("marketingRoutes", { routeKey, ...data });
    creating.current.set(routeKey, made);
    return Boolean(await made);
  };

  const openRoute = openKey ? ROUTES.find(r => r.key === openKey) : undefined;
  const openRec = openKey ? byKey.get(openKey) : undefined;

  return (
    <div className="page-theme page-theme-businesses">
      <PageHeader eyebrow="Businesses · Across every idea" title="Marketing"
        description="Every way to get in front of buyers: what it costs, what it tends to return, and which of your businesses it fits. Each idea's own Marketing tab stays where it is."
        actions={<Button className="rounded-full" onClick={addDialog.openNew}><Plus /> Add route</Button>} />

      <div className="growth-summary">
        <div><span>Routes in use</span><strong>{tracked.length}</strong></div>
        <div><span>Your spend / mo</span><strong>{money(spend)}</strong></div>
        <div><span>Revenue they bring / mo</span><strong>{money(back)}</strong></div>
        <div><span>Return per $1</span><strong>{spend ? `$${(back / spend).toFixed(2)}` : "—"}</strong></div>
      </div>

      <div className="growth-toolbar">
        <label className="growth-select">Show what fits
          <select value={focus} onChange={e => setFocus(e.target.value)}>
            <option value="">All routes</option>
            {groups.map(g => <optgroup key={g.key} label={g.label}>{g.ideas.map(i => <option key={i.id} value={i.id}>{i.title}</option>)}</optgroup>)}
          </select>
        </label>
        {focusIdea && <p className="text-sm text-muted-foreground">Bright cards fit <strong>{focusIdea.title}</strong> (by type, or because you linked it).</p>}
      </div>

      {FAMILIES.map(family => {
        const list = ROUTES.filter(r => r.family === family);
        return (
          <section key={family} className="growth-family">
            <h3 className="group-title">{family}</h3>
            <div className="route-grid">
              {list.map(route => {
                const rec = byKey.get(route.key);
                const fits = fitsFor(route);
                const dim = focusIdea && !linkedOrFits(route, focusIdea);
                const roi = rec?.monthlySpend ? (rec.monthlyReturn ?? 0) / rec.monthlySpend : null;
                return (
                  <button key={route.key} type="button" className={cn("route-card", `fam-${family.replace(/\s/g, "-").toLowerCase()}`, dim && "is-dim")} onClick={() => setOpenKey(route.key)}>
                    <span className="route-head"><route.icon className="size-4" /> <strong>{route.name}</strong>
                      {rec?.status && <span className={cn("route-status", `st-${rec.status.replace(/\s/g, "-").toLowerCase()}`)}>{rec.status}</span>}
                    </span>
                    <span className="route-line"><em>Cost</em> {route.cost}</span>
                    <span className="route-line"><em>Return</em> {route.roi}</span>
                    <span className="route-line"><em>Results</em> {route.time} · {route.effort} effort</span>
                    {rec && (rec.monthlySpend || rec.monthlyReturn) ? (
                      <span className="route-mine">You: {money(rec.monthlySpend)}/mo → {money(rec.monthlyReturn)}/mo{roi !== null ? ` · ${roi.toFixed(1)}×` : ""}</span>
                    ) : null}
                    <span className="route-fits">{fits.length ? `Fits ${fits.slice(0, 3).map(i => i.title).join(", ")}${fits.length > 3 ? ` +${fits.length - 3}` : ""}` : route.bestFor}</span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}

      {custom.length > 0 && (
        <section className="growth-family">
          <h3 className="group-title">Your own routes</h3>
          <div className="route-grid">
            {custom.map(r => (
              <button key={r.id} type="button" className="route-card fam-custom" onClick={() => addDialog.openEdit(r)}>
                <span className="route-head"><Megaphone className="size-4" /> <strong>{r.name || "Untitled route"}</strong>
                  {r.status && <span className={cn("route-status", `st-${r.status.replace(/\s/g, "-").toLowerCase()}`)}>{r.status}</span>}</span>
                {r.costNote && <span className="route-line"><em>Cost</em> {r.costNote}</span>}
                {r.roiNote && <span className="route-line"><em>Return</em> {r.roiNote}</span>}
                {(r.monthlySpend || r.monthlyReturn) ? <span className="route-mine">You: {money(r.monthlySpend)}/mo → {money(r.monthlyReturn)}/mo</span> : null}
                {r.bestFor && <span className="route-fits">{r.bestFor}</span>}
              </button>
            ))}
          </div>
        </section>
      )}

      <Dialog open={Boolean(openRoute)} onOpenChange={o => { if (!o) setOpenKey(null); }}>
        <DialogContent className="record-dialog route-dialog">
          {openRoute && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2"><openRoute.icon className="size-5" /> {openRoute.name}</DialogTitle>
                <DialogDescription>{openRoute.what}</DialogDescription>
              </DialogHeader>
              <dl className="route-facts">
                <div><dt>Typical cost</dt><dd>{openRoute.cost}</dd></div>
                <div><dt>Return</dt><dd>{openRoute.roi}</dd></div>
                <div><dt>Time to results</dt><dd>{openRoute.time}</dd></div>
                <div><dt>Effort</dt><dd>{openRoute.effort}</dd></div>
                <div className="wide"><dt>Best for</dt><dd>{openRoute.bestFor}</dd></div>
              </dl>
              <div>
                <p className="chip-group-label">How to start</p>
                <ol className="route-steps">{openRoute.start.map(s => <li key={s}>{s}</li>)}</ol>
              </div>
              <div className="route-mine-edit">
                <p className="chip-group-label">Your numbers</p>
                <div className="chip-row">
                  {STATUSES.map(s => (
                    <button key={s} type="button" className={cn("pick-chip", openRec?.status === s && "is-on")}
                      onClick={() => void saveField(openRoute.key, { status: openRec?.status === s ? "" : s })}>{s}</button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3 mt-3">
                  <Editable label="Your spend / mo" type="money" value={openRec?.monthlySpend ?? null} onSave={v => saveField(openRoute.key, { monthlySpend: v === null ? null : Number(v) })} />
                  <Editable label="Revenue it brings / mo" type="money" value={openRec?.monthlyReturn ?? null} onSave={v => saveField(openRoute.key, { monthlyReturn: v === null ? null : Number(v) })} />
                </div>
                <Editable className="mt-3" label="Notes" type="textarea" value={openRec?.notes ?? ""} placeholder="What you tried, what happened" onSave={v => saveField(openRoute.key, { notes: String(v ?? "") })} />
              </div>
              <div>
                <p className="chip-group-label">Use it for</p>
                <IdeaChips groups={groups} selected={openRec?.ideaIds ?? []} limitTo={["active", "ideas", "products"]}
                  onToggle={id => void saveField(openRoute.key, { ideaIds: toggleId(openRec?.ideaIds, id) })} />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <RecordDialog open={addDialog.isOpen} onOpenChange={o => { if (!o) addDialog.close(); }}
        title={addDialog.record ? "Edit route" : "Add a marketing route"} description="Site-only; it does not go to the Sheets."
        fields={FORMS.marketingRoutes}
        initial={addDialog.record ?? { status: "Considering" }}
        onSubmit={values => (addDialog.record ? update("marketingRoutes", addDialog.record.id, values) : create("marketingRoutes", { routeKey: `custom-${Date.now()}`, ...values }))}
        onDelete={addDialog.record ? () => void archive("marketingRoutes", (addDialog.record as MarketingRouteRecord).id, (addDialog.record as MarketingRouteRecord).name || "route") : undefined} />
    </div>
  );
}
