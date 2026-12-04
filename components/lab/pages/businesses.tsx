"use client";

import { useMemo } from "react";
import { Moon, Plus, Sprout, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isSetAside, isVenture, type Idea } from "@/lib/domain";
import { OpportunityLibrary } from "../idea-views";
import { FILTERS, MIXED_COLUMNS, SORTS, validationFilter } from "../library-defs";
import { SectionTabs } from "../section-tabs";
import { useLab } from "../store";
import { PageHeader } from "../ui";

const PRODUCT_TYPES = new Set(["Ecommerce", "Digital Product", "Consumer Product", "Technology Product", "Software", "Content", "Reselling"]);
const ASSET_TYPES = new Set(["Asset", "Property", "Acquisition"]);
const ACTIVE = /building|earning|validated|testing|launch/i;
const KIND_ORDER = ["Products & Brands", "Services", "Assets & Property", "Companies & Other"];
const kindOf = (i: Idea) => PRODUCT_TYPES.has(i.opportunityType) ? "Products & Brands"
  : i.opportunityType === "Service Business" ? "Services"
  : ASSET_TYPES.has(i.opportunityType) ? "Assets & Property" : "Companies & Other";

/**
 * Ventures: three shelves over the same business ideas.
 * Active = decided and being built. Incipient = the ones you are considering most. Dormant = parked (right-click › Mark dormant).
 */
export function BusinessesPage({ tab = "active" }: { tab?: string }) {
  const { data, setAddIdeaOpen } = useLab();
  const shelf = tab === "dormant" ? "dormant" : tab === "active" ? "active" : "incipient";
  const businesses = useMemo(() => data.ideas.filter(i => isVenture(i) || i.ventureTrack === "Venture Studio"), [data.ideas]);
  const dormant = useMemo(() => businesses.filter(isSetAside), [businesses]);
  const awake = useMemo(() => businesses.filter(i => !isSetAside(i)), [businesses]);
  // Early Venture Studio (Discover/Validate) stays Incipient until it is clearly building.
  const active = useMemo(() => awake.filter(i => {
    if (i.active) return true;
    if (ACTIVE.test(i.status) || ["Build", "Launch", "Scale"].includes(i.stage)) return true;
    if (i.ventureTrack === "Venture Studio" && !["Discover", "Validate"].includes(i.stage)) return true;
    return false;
  }), [awake]);
  const incipient = useMemo(() => awake.filter(i => !active.includes(i)), [awake, active]);
  const list = shelf === "incipient" ? incipient : shelf === "dormant" ? dormant : active;
  const copy = shelf === "incipient"
    ? { icon: Sprout, title: "Incipient", text: "Ideas from the full list you are considering most. Not decided yet; grouped by kind. When you commit, mark one Active." }
    : shelf === "dormant"
      ? { icon: Moon, title: "Dormant", text: "Parked for now. Right-click any venture and choose Mark dormant to move it here, or Wake up to bring it back." }
      : { icon: Store, title: "Active", text: "Ventures you have fully decided to build. They get full planning, brand, marketing, finance, and roadmap tools." };

  return (
    <div className="page-theme page-theme-businesses">
      <PageHeader eyebrow="From Possibility to Company" title="Ventures"
        description="Active ventures you are building, incipient ones you are weighing most, and dormant ones parked for later."
        actions={<Button className="rounded-full" onClick={() => setAddIdeaOpen(true)}><Plus /> Add Venture</Button>} />
      <div className="section-identity"><span className="area-icon"><copy.icon /></span><div><strong>{copy.title}</strong><p>{copy.text}</p></div></div>
      <SectionTabs base="businesses" active={shelf} tabs={[["active", "Active", active.length], ["incipient", "Incipient", incipient.length], ["dormant", "Dormant", dormant.length]]} />
      <OpportunityLibrary ideas={list} storageKey={`businesses:${shelf}`} showDormant={shelf === "dormant"}
        groupBy={shelf === "incipient" ? kindOf : undefined} groupOrder={KIND_ORDER}
        filters={[FILTERS.active, FILTERS.horizon, FILTERS.style, FILTERS.category, FILTERS.type, FILTERS.stage, validationFilter(data.assumptionsByIdea), FILTERS.startupMax]}
        sorts={[SORTS.recent, SORTS.potential, SORTS.score, SORTS.startup, SORTS.name]}
        columns={MIXED_COLUMNS}
        emptyText={shelf === "dormant" ? "Nothing dormant. Right-click a venture and choose Mark dormant to park it here." : "Capture a venture here, then move it forward when it earns your attention."} />
    </div>
  );
}
