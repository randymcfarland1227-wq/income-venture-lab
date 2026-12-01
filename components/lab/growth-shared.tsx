"use client";

import { useMemo } from "react";
import { Check } from "lucide-react";
import { isIncomePipelineIdea, isInvestmentIdea, isVenture, type Idea } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { useLab } from "./store";

const ACTIVE = /building|earning|validated|testing|launch/i;
const PRODUCT_TYPES = new Set(["Ecommerce", "Digital Product", "Consumer Product", "Technology Product", "Software", "Content"]);

export type PickGroup = { key: string; label: string; ideas: Idea[] };

/** Ideas grouped the way the sidebar groups them, for the Marketing, Research and Forecast pickers. */
export function usePickGroups(): PickGroup[] {
  const { data } = useLab();
  return useMemo(() => {
    const live = data.ideas.filter(i => !i.deletedAt);
    const business = live.filter(i => isVenture(i) || i.ventureTrack === "Venture Studio");
    const isActive = (i: Idea) => Boolean(i.active) || ACTIVE.test(i.status) || ["Build", "Launch", "Scale"].includes(i.stage);
    const active = business.filter(isActive);
    const products = business.filter(i => !isActive(i) && PRODUCT_TYPES.has(i.opportunityType));
    const ideas = business.filter(i => !isActive(i) && !PRODUCT_TYPES.has(i.opportunityType));
    const used = new Set(business.map(i => i.id));
    const opps = live.filter(i => !used.has(i.id) && isIncomePipelineIdea(i) && !isInvestmentIdea(i) && !i.maybeLater);
    return [
      { key: "active", label: "Active businesses", ideas: active },
      { key: "ideas", label: "Business & brand ideas", ideas },
      { key: "products", label: "Products & brands", ideas: products },
      { key: "opps", label: "Opportunities", ideas: opps },
    ].filter(g => g.ideas.length);
  }, [data.ideas]);
}

/** Tap-to-toggle chips for linking records to ideas. */
export function IdeaChips({ groups, selected, onToggle, limitTo }: {
  groups: PickGroup[]; selected: string[]; onToggle: (id: string) => void; limitTo?: string[];
}) {
  return (
    <div className="grid gap-3">
      {groups.filter(g => !limitTo || limitTo.includes(g.key)).map(g => (
        <div key={g.key}>
          <p className="chip-group-label">{g.label}</p>
          <div className="chip-row">
            {g.ideas.map(i => {
              const on = selected.includes(i.id);
              return (
                <button key={i.id} type="button" className={cn("pick-chip", on && "is-on")} aria-pressed={on} onClick={() => onToggle(i.id)}>
                  {on && <Check className="size-3" />} {i.title}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export const toggleId = (list: string[] | undefined, id: string) =>
  (list ?? []).includes(id) ? (list ?? []).filter(x => x !== id) : [...(list ?? []), id];
