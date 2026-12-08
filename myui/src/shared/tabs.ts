/**
 * Tabs: each one focused on an aspect of the home (a room, safety, comfort…).
 *
 * A tab is a list of sections; a section picks entities either by name or by
 * selectors (area, label, domain, device class). The server resolves a tab
 * into a `TabView` (ordered entity ids per section), and each screen only
 * receives the entities of the tab it is showing.
 *
 * Layout and look are not decided here: `layout`, `variant` and `framed` are
 * hints the design layer reads. Pure functions, no I/O.
 */
import { domainOf, type Entity } from "./entities";

/** Plain text, or one text per language. */
export type Text = string | { it?: string; en?: string };

type OneOrMany = string | string[];

/** Every field given must match; a list inside a field means "any of". */
export interface Selector {
  entity?: OneOrMany;
  area?: OneOrMany;
  label?: OneOrMany;
  domain?: OneOrMany;
  device_class?: OneOrMany;
}

export interface ItemConfig {
  entity: string;
  /** Draw a frame around this item. Items are borderless unless asked. */
  framed?: boolean;
  /** Free-form hint for the design layer, e.g. "hero", "compact". */
  variant?: string;
}

export interface SectionConfig {
  title?: Text;
  /** Free-form layout hint for the design layer, e.g. "row", "grid", "hero". */
  layout?: string;
  framed?: boolean;
  /** Listed entities, shown first and in this order. */
  entities?: (string | ItemConfig)[];
  /** Entities matching any selector, sorted by kind then name. */
  include?: Selector[];
  exclude?: Selector[];
}

export interface TabConfig {
  id: string;
  title?: Text;
  icon?: string;
  /** Shorthand for a room tab: the area's name and everything placed in it. */
  area?: string;
  sections?: SectionConfig[];
}

export interface TabSummary {
  id: string;
  title: Text;
  icon?: string;
}

export interface ViewItem {
  id: string;
  framed?: true;
  variant?: string;
}

export interface ViewSection {
  title?: Text;
  layout?: string;
  framed?: true;
  items: ViewItem[];
}

export interface TabView {
  id: string;
  sections: ViewSection[];
}

export interface Area {
  area_id: string;
  name: string;
}

export interface Label {
  label_id: string;
  name: string;
}

/** What selectors are matched against. */
export interface ResolveContext {
  entities: ReadonlyMap<string, Entity>;
  areas: Area[];
  labels: Label[];
  entityAreas: Record<string, string>;
  entityLabels: Record<string, string[]>;
  excluded: ReadonlySet<string>;
}

/** Domains a screen knows how to show. Selectors never pick anything else. */
export const SHOWN_DOMAINS = new Set([
  "light", "switch", "fan", "input_boolean", "climate", "sensor", "binary_sensor",
  "scene", "script", "lock", "cover", "alarm_control_panel",
]);

const ACTIONS = new Set(["scene", "script"]);
const KIND_ORDER: Record<string, number> = {
  climate: 0, alarm_control_panel: 1, lock: 2, cover: 3,
  light: 4, switch: 4, fan: 4, input_boolean: 4,
  binary_sensor: 5, sensor: 6, scene: 7, script: 7,
};

export const SAFETY_CLASSES = {
  openings: ["door", "window", "opening", "garage_door", "lock"],
  presence: ["motion", "occupancy", "presence"],
  alarms: ["smoke", "gas", "carbon_monoxide", "moisture", "safety", "tamper"],
};

/** Tabs used until the household writes its own. */
export function defaultTabs(areas: Area[]): TabConfig[] {
  return [
    ...areas.map((a): TabConfig => ({ id: `area-${a.area_id}`, area: a.area_id, icon: "room" })),
    {
      id: "safety",
      title: { it: "Sicurezza", en: "Safety" },
      icon: "safety",
      sections: [
        { title: { it: "Allarmi", en: "Alarms" }, include: [{ domain: "alarm_control_panel" }, { domain: "binary_sensor", device_class: SAFETY_CLASSES.alarms }] },
        { title: { it: "Porte e finestre", en: "Doors and windows" }, include: [{ domain: "lock" }, { domain: "binary_sensor", device_class: SAFETY_CLASSES.openings }] },
        { title: { it: "Presenza", en: "Presence" }, include: [{ domain: "binary_sensor", device_class: SAFETY_CLASSES.presence }] },
      ],
    },
    {
      id: "comfort",
      title: { it: "Comfort", en: "Comfort" },
      icon: "comfort",
      sections: [
        { title: { it: "Clima", en: "Climate" }, include: [{ domain: ["climate", "fan"] }] },
        { title: { it: "Ambiente", en: "Air" }, include: [{ domain: "sensor", device_class: ["temperature", "humidity", "carbon_dioxide", "pm25"] }] },
      ],
    },
  ];
}

/** Sections of a room tab declared only by `area`. */
function roomSections(area: string): SectionConfig[] {
  return [
    { layout: "row", include: [{ area, domain: [...ACTIONS] }] },
    { include: [{ area, domain: [...SHOWN_DOMAINS].filter((d) => !ACTIONS.has(d)) }] },
  ];
}

const list = (v: OneOrMany | undefined) => (v === undefined ? undefined : Array.isArray(v) ? v : [v]);
const fold = (s: string) => s.trim().toLocaleLowerCase();

function matchesNamed(ids: string[] | undefined, known: { id: string; name: string }[], wanted: OneOrMany | undefined): boolean {
  const want = list(wanted);
  if (!want) return true;
  if (!ids?.length) return false;
  const targets = new Set<string>();
  for (const w of want) {
    targets.add(w);
    for (const k of known) if (fold(k.name) === fold(w)) targets.add(k.id);
  }
  return ids.some((id) => targets.has(id));
}

export function matches(id: string, sel: Selector, ctx: ResolveContext): boolean {
  const e = ctx.entities.get(id);
  if (!e) return false;
  const ent = list(sel.entity);
  if (ent && !ent.includes(id)) return false;
  const dom = list(sel.domain);
  if (dom && !dom.includes(domainOf(id))) return false;
  const dc = list(sel.device_class);
  if (dc && !dc.includes(String(e.attributes.device_class ?? ""))) return false;
  const area = ctx.entityAreas[id];
  if (!matchesNamed(area ? [area] : undefined, ctx.areas.map((a) => ({ id: a.area_id, name: a.name })), sel.area)) return false;
  if (!matchesNamed(ctx.entityLabels[id], ctx.labels.map((l) => ({ id: l.label_id, name: l.name })), sel.label)) return false;
  return true;
}

const nameOf = (e: Entity) => String(e.attributes.friendly_name ?? e.entity_id).toLocaleLowerCase();

export function resolveTab(tab: TabConfig, ctx: ResolveContext): TabView {
  const sections = tab.sections ?? (tab.area ? roomSections(tab.area) : []);
  const out: ViewSection[] = [];
  for (const s of sections) {
    const items: ViewItem[] = [];
    const seen = new Set<string>();
    for (const raw of s.entities ?? []) {
      const item = typeof raw === "string" ? { entity: raw } : raw;
      if (seen.has(item.entity) || !ctx.entities.has(item.entity)) continue;
      seen.add(item.entity);
      items.push({ id: item.entity, ...(item.framed ? { framed: true } : {}), ...(item.variant ? { variant: item.variant } : {}) });
    }
    if (s.include?.length) {
      const picked: Entity[] = [];
      for (const [id, e] of ctx.entities) {
        if (seen.has(id) || ctx.excluded.has(id) || !SHOWN_DOMAINS.has(domainOf(id))) continue;
        if (!s.include.some((sel) => matches(id, sel, ctx))) continue;
        if (s.exclude?.some((sel) => matches(id, sel, ctx))) continue;
        picked.push(e);
      }
      picked.sort(
        (a, b) =>
          (KIND_ORDER[domainOf(a.entity_id)] ?? 9) - (KIND_ORDER[domainOf(b.entity_id)] ?? 9) ||
          nameOf(a).localeCompare(nameOf(b)),
      );
      for (const e of picked) items.push({ id: e.entity_id });
    }
    if (!items.length) continue; // empty sections are not shown
    out.push({
      ...(s.title !== undefined ? { title: s.title } : {}),
      ...(s.layout ? { layout: s.layout } : {}),
      ...(s.framed ? { framed: true } : {}),
      items,
    });
  }
  return { id: tab.id, sections: out };
}

/** Every entity a view shows: the only ones a screen on that tab receives or may control. */
export function idsOf(view: TabView): Set<string> {
  const ids = new Set<string>();
  for (const s of view.sections) for (const i of s.items) ids.add(i.id);
  return ids;
}

export function summarize(tab: TabConfig, areas: Area[]): TabSummary {
  const title = tab.title ?? areas.find((a) => a.area_id === tab.area)?.name ?? tab.area ?? tab.id;
  return { id: tab.id, title, ...(tab.icon ? { icon: tab.icon } : {}) };
}

/**
 * Reads a tabs file (already parsed from YAML). Lenient: bad entries are
 * skipped and reported, so one typo doesn't blank the screen.
 */
export function parseTabs(raw: unknown): { tabs: TabConfig[]; errors: string[] } {
  const errors: string[] = [];
  const root = (raw as { tabs?: unknown } | null)?.tabs ?? raw;
  if (!Array.isArray(root)) return { tabs: [], errors: ["expected a list of tabs under `tabs:`"] };
  const tabs: TabConfig[] = [];
  const ids = new Set<string>();
  root.forEach((t, i) => {
    if (!t || typeof t !== "object") return errors.push(`tab ${i + 1}: not an object`);
    const tab = t as TabConfig;
    if (typeof tab.id !== "string" || !tab.id) return errors.push(`tab ${i + 1}: missing id`);
    if (ids.has(tab.id)) return errors.push(`tab ${tab.id}: duplicate id`);
    if (!tab.area && !Array.isArray(tab.sections)) return errors.push(`tab ${tab.id}: needs sections or area`);
    ids.add(tab.id);
    tabs.push(tab);
  });
  return { tabs, errors };
}

/**
 * Attributes a screen uses, per domain. Everything else (pictures, long lists,
 * vendor extras) stays on the server.
 */
const COMMON_ATTRS = ["friendly_name", "device_class", "unit_of_measurement"];
const DOMAIN_ATTRS: Record<string, string[]> = {
  light: ["brightness", "color_mode", "supported_color_modes"],
  fan: ["percentage"],
  climate: ["current_temperature", "temperature", "target_temp_step", "min_temp", "max_temp", "hvac_action", "hvac_modes"],
  cover: ["current_position"],
};

export function slim(e: Entity): Entity {
  const keep = [...COMMON_ATTRS, ...(DOMAIN_ATTRS[domainOf(e.entity_id)] ?? [])];
  const attributes: Record<string, unknown> = {};
  for (const k of keep) if (k in e.attributes) attributes[k] = e.attributes[k];
  return { ...e, attributes };
}
