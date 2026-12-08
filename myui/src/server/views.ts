/**
 * Per-screen subscriptions. Each screen shows one tab and receives only the
 * entities of that tab, trimmed to the attributes the screen uses. Switching
 * tab swaps the subscription: one snapshot of the new tab, then its patches.
 */
import type { Entity } from "../shared/entities";
import type { ServerMessage } from "../shared/protocol";
import {
  defaultTabs, idsOf, type ResolveContext, resolveTab, slim, summarize, type TabConfig, type TabSummary, type TabView,
} from "../shared/tabs";
import type { Hub } from "./hub";

export interface Screen {
  send(msg: ServerMessage): void;
}

interface Resolved {
  view: TabView;
  ids: Set<string>;
  json: string;
}

export class Views {
  /** Tabs from the household's tabs file; null means "use the defaults". */
  private configured: TabConfig[] | null = null;
  private screens = new Map<Screen, string | null>();
  private resolved = new Map<string, Resolved>();
  /** Last trimmed row sent for each entity, so invisible changes aren't sent. */
  private wire = new Map<string, Entity>();
  private lastTabs = "";

  constructor(private hub: Hub) {}

  tabs(): TabConfig[] {
    return this.configured ?? defaultTabs(this.hub.registries.areas);
  }

  summaries(): TabSummary[] {
    return this.tabs().map((t) => summarize(t, this.hub.registries.areas));
  }

  setConfig(tabs: TabConfig[] | null) {
    this.configured = tabs;
    this.refresh();
  }

  add(screen: Screen) {
    this.screens.set(screen, null);
  }

  remove(screen: Screen) {
    this.screens.delete(screen);
  }

  /** The screen now shows `tabId`. Unknown ids fall back to the first tab. */
  open(screen: Screen, tabId: string) {
    const tabs = this.tabs();
    const tab = tabs.find((t) => t.id === tabId) ?? tabs[0];
    if (!tab) {
      this.screens.set(screen, null);
      screen.send({ t: "view", view: { id: tabId, sections: [] }, entities: [] });
      return;
    }
    this.screens.set(screen, tab.id);
    this.sendView(screen, this.resolve(tab.id)!);
  }

  /** A screen may only control what its tab shows. */
  allows(screen: Screen, entityId: string): boolean {
    const tab = this.screens.get(screen);
    return tab ? (this.resolved.get(tab)?.ids.has(entityId) ?? false) : false;
  }

  /** Live changes from the hub, filtered per screen. */
  patch(upsert: Entity[], remove: string[], structural: boolean) {
    const changed: Entity[] = [];
    for (const row of upsert) {
      const next = slim(row);
      const prev = this.wire.get(row.entity_id);
      if (prev && sameRow(prev, next)) continue;
      this.wire.set(row.entity_id, next);
      changed.push(next);
    }
    for (const id of remove) this.wire.delete(id);

    // New or removed entities can change what a tab shows: resolve again first.
    if (structural) this.refresh();

    if (!changed.length && !remove.length) return;
    for (const [screen, tab] of this.screens) {
      if (!tab) continue;
      const ids = this.resolved.get(tab)?.ids;
      if (!ids) continue;
      const up = changed.filter((e) => ids.has(e.entity_id));
      const rm = remove.filter((id) => ids.has(id));
      if (up.length || rm.length) screen.send({ t: "patch", tab, upsert: up, remove: rm });
    }
  }

  /**
   * Registries, the tabs file or the set of entities changed: resolve every
   * shown tab again and resend those whose layout changed.
   */
  refresh() {
    const summaries = this.summaries();
    const tabsJson = JSON.stringify(summaries);
    if (tabsJson !== this.lastTabs) {
      this.lastTabs = tabsJson;
      for (const screen of this.screens.keys()) screen.send({ t: "tabs", tabs: summaries });
    }
    const before = this.resolved;
    this.resolved = new Map();
    const valid = new Set(this.tabs().map((t) => t.id));
    for (const [screen, tab] of this.screens) {
      if (!tab) continue;
      if (!valid.has(tab)) {
        // The tab is gone: move the screen to the first one.
        this.open(screen, "");
        continue;
      }
      const now = this.resolve(tab)!;
      if (before.get(tab)?.json !== now.json) this.sendView(screen, now);
    }
  }

  private resolve(tabId: string): Resolved | undefined {
    const cached = this.resolved.get(tabId);
    if (cached) return cached;
    const tab = this.tabs().find((t) => t.id === tabId);
    if (!tab) return undefined;
    const view = resolveTab(tab, this.context());
    const r = { view, ids: idsOf(view), json: JSON.stringify(view) };
    this.resolved.set(tabId, r);
    return r;
  }

  private context(): ResolveContext {
    const r = this.hub.registries;
    return {
      entities: this.hub.entities,
      areas: r.areas,
      labels: r.labels,
      entityAreas: r.entityAreas,
      entityLabels: r.entityLabels,
      excluded: new Set(r.excluded),
    };
  }

  private sendView(screen: Screen, r: Resolved) {
    const entities: Entity[] = [];
    for (const id of r.ids) {
      const row = this.hub.entities.get(id);
      if (!row) continue;
      let w = this.wire.get(id);
      if (!w) this.wire.set(id, (w = slim(row)));
      entities.push(w);
    }
    screen.send({ t: "view", view: r.view, entities });
  }
}

function sameRow(a: Entity, b: Entity): boolean {
  return (
    a.state === b.state &&
    a.last_changed === b.last_changed &&
    JSON.stringify(a.attributes) === JSON.stringify(b.attributes)
  );
}
