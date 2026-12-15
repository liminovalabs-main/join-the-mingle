"use client";

import * as React from "react";
import { getPlatformConfig, PlatformCategoryOption, PlatformConfigResponse } from "@/lib/api/core";

export const DEFAULT_PLATFORM_CATEGORIES: PlatformCategoryOption[] = [
  { slug: "cultural", label: "Arts & Culture" },
  { slug: "games", label: "Games & Trivia" },
  { slug: "cooking", label: "Cooking Classes" },
  { slug: "wine_tasting", label: "Wine Tastings" },
  { slug: "wellness", label: "Wellness" },
  { slug: "physical_activities", label: "Physical Activities" },
  { slug: "cocktails", label: "Cocktail Evenings" },
  { slug: "dinner", label: "Dinner Parties" },
  { slug: "brunch", label: "Brunches" },
  { slug: "other", label: "Other" },
];

export const DEFAULT_PLATFORM_CONFIG: PlatformConfigResponse = {
  success: true,
  require_identity_verification: false,
  require_sms_verification: true,
  booking_fee: "2.00",
  categories: DEFAULT_PLATFORM_CATEGORIES,
  areas: [],
};

let cachedConfig: PlatformConfigResponse | null = null;
let inflightPromise: Promise<PlatformConfigResponse> | null = null;

export function invalidatePlatformConfigCache() {
  cachedConfig = null;
  inflightPromise = null;
}

async function fetchCachedConfig(): Promise<PlatformConfigResponse> {
  if (cachedConfig) return cachedConfig;
  if (!inflightPromise) {
    inflightPromise = getPlatformConfig()
      .then((data) => {
        cachedConfig = {
          ...DEFAULT_PLATFORM_CONFIG,
          ...data,
          categories:
            Array.isArray(data.categories) && data.categories.length > 0
              ? data.categories
              : DEFAULT_PLATFORM_CATEGORIES,
        };
        return cachedConfig;
      })
      .catch(() => DEFAULT_PLATFORM_CONFIG)
      .finally(() => {
        inflightPromise = null;
      });
  }
  return inflightPromise;
}

export function usePlatformConfig() {
  const [config, setConfig] = React.useState<PlatformConfigResponse>(
    cachedConfig || DEFAULT_PLATFORM_CONFIG
  );
  const [loaded, setLoaded] = React.useState<boolean>(Boolean(cachedConfig));

  const refresh = React.useCallback(async () => {
    invalidatePlatformConfigCache();
    const fresh = await fetchCachedConfig();
    setConfig(fresh);
    setLoaded(true);
    return fresh;
  }, []);

  React.useEffect(() => {
    let active = true;
    fetchCachedConfig().then((data) => {
      if (active) {
        setConfig(data);
        setLoaded(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return { config, loaded, refresh };
}
