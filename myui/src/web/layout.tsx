/**
 * Layout primitives for a tab. Structure only: a tab is a vertical flow of
 * sections, a section is a flow of items. No borders, no cards: the look
 * (spacing, columns per `layout` hint, frames) comes from the design tokens
 * and the Claude Design sketch, through the data-* attributes set here.
 */
import { For, Match, Show, Switch } from "solid-js";
import { domainOf } from "../shared/entities";
import type { TabSummary, ViewItem, ViewSection } from "../shared/tabs";
import { ClimateControl } from "./climate";
import { ActionControl, SensorReading, StateReading, ToggleControl } from "./controls";
import { Icon, tabIcons } from "./icons";
import { t, text } from "./i18n";

const TOGGLES = new Set(["light", "switch", "fan", "input_boolean"]);
const READINGS = new Set(["sensor", "binary_sensor"]);
const ACTIONS = new Set(["scene", "script"]);

/** Picks the control for an entity. */
export function Item(props: { item: ViewItem }) {
  const d = () => domainOf(props.item.id);
  return (
    <Switch fallback={<StateReading item={props.item} />}>
      <Match when={TOGGLES.has(d())}><ToggleControl item={props.item} /></Match>
      <Match when={d() === "climate"}><ClimateControl item={props.item} /></Match>
      <Match when={READINGS.has(d())}><SensorReading item={props.item} /></Match>
      <Match when={ACTIONS.has(d())}><ActionControl item={props.item} /></Match>
    </Switch>
  );
}

/** A run of items, optionally titled. `layout` is passed through as a hint. */
export function Section(props: { section: ViewSection }) {
  return (
    <section
      class="section"
      data-layout={props.section.layout ?? "flow"}
      data-framed={props.section.framed ? "" : undefined}
      aria-label={text(props.section.title) || undefined}
    >
      <Show when={props.section.title !== undefined}>
        <h2 class="section-title">{text(props.section.title)}</h2>
      </Show>
      <div class="section-items">
        <For each={props.section.items}>{(item) => <Item item={item} />}</For>
      </div>
    </section>
  );
}

/** One button per tab. Where it sits (top, bottom, side rail) is the design's call. */
export function TabBar(props: { tabs: TabSummary[]; current: string | null; onSelect: (id: string) => void }) {
  return (
    <nav class="tabbar" aria-label={t("tabs")}>
      <For each={props.tabs}>
        {(tab) => (
          <button
            type="button"
            class="tab"
            aria-current={props.current === tab.id ? "page" : undefined}
            onClick={() => props.onSelect(tab.id)}
          >
            <Show when={tab.icon && tabIcons[tab.icon]}>
              <Icon path={tabIcons[tab.icon!]!} class="size-5" />
            </Show>
            <span>{text(tab.title)}</span>
          </button>
        )}
      </For>
    </nav>
  );
}
