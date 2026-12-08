/**
 * The household's own files, in the add-on's config folder
 * (/addon_configs/<slug>_myui on the Home Assistant host):
 *
 * - tabs.yaml  the tabs and what goes in them; without it, default tabs are used
 * - theme.css  design tokens from the style guide, loaded after the built-in ones
 *
 * Both are watched: saving a file updates every open screen.
 */
import { existsSync, watch } from "node:fs";
import { join } from "node:path";
import { parseTabs, type TabConfig } from "../shared/tabs";

export const TABS_FILE = "tabs.yaml";
export const THEME_FILE = "theme.css";

export async function loadTabs(dir: string): Promise<TabConfig[] | null> {
  const path = join(dir, TABS_FILE);
  const file = Bun.file(path);
  if (!(await file.exists())) return null;
  let raw: unknown;
  try {
    raw = Bun.YAML.parse(await file.text());
  } catch (e) {
    console.error(`[myui] ${path} is not valid YAML, using default tabs:`, e instanceof Error ? e.message : e);
    return null;
  }
  const { tabs, errors } = parseTabs(raw);
  for (const err of errors) console.warn(`[myui] ${TABS_FILE}: ${err}`);
  if (!tabs.length) {
    console.warn(`[myui] ${TABS_FILE} has no usable tabs, using default tabs`);
    return null;
  }
  console.log(`[myui] ${tabs.length} tabs from ${path}`);
  return tabs;
}

/** Calls `onChange` (debounced) when a file in the config folder changes. */
export function watchConfig(dir: string, onChange: (file: string) => void) {
  if (!existsSync(dir)) return;
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  try {
    watch(dir, (_event, name) => {
      if (!name) return;
      clearTimeout(timers.get(name));
      timers.set(name, setTimeout(() => onChange(name), 200));
    });
  } catch (e) {
    console.warn("[myui] cannot watch the config folder; restart the add-on after editing:", e);
  }
}
