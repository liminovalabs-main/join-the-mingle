"use client";

import * as React from "react";
import {
  Sparkles,
  Trophy,
  ChefHat,
  Wine,
  Flower2,
  Activity,
  GlassWater,
  Utensils,
  Coffee,
  Tag,
} from "lucide-react";
import { PlatformCategoryOption } from "@/lib/api/core";

export interface CategoryOption {
  key: string;
  label: string;
  icon?: React.ElementType;
}

const CATEGORY_ICON_MAP: Record<string, React.ElementType> = {
  cultural: Sparkles,
  games: Trophy,
  cooking: ChefHat,
  wine_tasting: Wine,
  wellness: Flower2,
  physical_activities: Activity,
  cocktails: GlassWater,
  dinner: Utensils,
  brunch: Coffee,
};

export const CATEGORIES: CategoryOption[] = [
  { key: "all", label: "All Experiences" },
  { key: "cultural", label: "Arts & Culture", icon: Sparkles },
  { key: "games", label: "Games & Trivia", icon: Trophy },
  { key: "cooking", label: "Cooking Classes", icon: ChefHat },
  { key: "wine_tasting", label: "Wine Tastings", icon: Wine },
  { key: "wellness", label: "Wellness", icon: Flower2 },
  { key: "physical_activities", label: "Physical Activities", icon: Activity },
  { key: "cocktails", label: "Cocktail Evenings", icon: GlassWater },
  { key: "dinner", label: "Dinner Parties", icon: Utensils },
  { key: "brunch", label: "Brunches", icon: Coffee },
];

interface CategoryPillsProps {
  selectedCategory: string;
  onSelectCategory: (categoryKey: string) => void;
  dynamicCategories?: PlatformCategoryOption[];
}

export function CategoryPills({
  selectedCategory,
  onSelectCategory,
  dynamicCategories,
}: CategoryPillsProps) {
  const items = React.useMemo<CategoryOption[]>(() => {
    if (!dynamicCategories || dynamicCategories.length === 0) {
      return CATEGORIES;
    }
    const mapped: CategoryOption[] = [{ key: "all", label: "All Experiences" }];
    for (const c of dynamicCategories) {
      if (c.slug === "other") continue;
      mapped.push({
        key: c.slug,
        label: c.label,
        icon: CATEGORY_ICON_MAP[c.slug] || Tag,
      });
    }
    return mapped;
  }, [dynamicCategories]);

  return (
    <div className="w-full overflow-x-auto no-scrollbar [scrollbar-width:none] [&::-webkit-scrollbar]:hidden py-2">
      <div className="flex items-center gap-2.5 min-w-max">
        {items.map((cat) => {
          const isSelected = selectedCategory === cat.key;
          const Icon = cat.icon;
          return (
            <button
              key={cat.key}
              type="button"
              onClick={() => onSelectCategory(cat.key)}
              className={`flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                isSelected
                  ? "bg-brand-coral text-white shadow-md shadow-brand-coral/25 ring-2 ring-brand-coral/30"
                  : "bg-white text-brand-navy/70 hover:bg-brand-stone/30 border border-border/70 hover:text-brand-navy"
              }`}
            >
              {Icon && <Icon className="h-3.5 w-3.5" />}
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
