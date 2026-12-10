import { computed } from "vue";
import { useData } from "vitepress";
import { translationOf } from "../pages.ts";

// Stands in for the default theme's composables/langs (aliased in config.mts), with the same API.
export function useLangs({ correspondingLink = false } = {}) {
  const { site, localeIndex, page, hash } = useData();
  const currentLang = computed(() => ({
    label: site.value.locales[localeIndex.value]?.label,
    link: site.value.locales[localeIndex.value]?.link || (localeIndex.value === "root" ? "/" : `/${localeIndex.value}/`),
  }));
  const localeLinks = computed(() =>
    Object.entries(site.value.locales).flatMap(([key, value]) => {
      if (currentLang.value.label === value.label) return [];
      const home = value.link || (key === "root" ? "/" : `/${key}/`);
      const same = correspondingLink ? translationOf(page.value.relativePath, key === "root" ? "en" : "pt") : null;
      return { text: value.label, link: same ? `${same}${hash.value}` : home };
    }),
  );
  return { localeLinks, currentLang };
}
