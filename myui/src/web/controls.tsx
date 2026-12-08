/**
 * Controls and readings. Borderless by default: they sit on the tab's surface
 * and flow together. A frame is drawn only when the tab asks (`framed`).
 * Neutral placeholders until the Claude Design sketch defines the look.
 */
import { createSignal, onCleanup, Show } from "solid-js";
import { domainOf, type Entity } from "../shared/entities";
import type { ViewItem } from "../shared/tabs";
import { Icon, icons } from "./icons";
import { formatNumber, t } from "./i18n";
import { call, home } from "./store";

/** Attributes every control carries, for the design layer to style. */
export const look = (item: ViewItem) => ({
  "data-framed": item.framed ? "" : undefined,
  "data-variant": item.variant,
  "data-domain": domainOf(item.id),
});

export const nameOf = (e: Entity | undefined, id: string) =>
  (e?.attributes.friendly_name as string | undefined) ?? id.split(".")[1]!.replaceAll("_", " ");

export const isUnavailable = (e: Entity | undefined) => !e || e.state === "unavailable" || e.state === "unknown";

function toggleIcon(id: string, on: boolean) {
  switch (domainOf(id)) {
    case "light": return on ? icons.lightOn : icons.lightOff;
    case "fan": return icons.fan;
    case "input_boolean": return icons.toggle;
    default: return icons.plug;
  }
}

/** Lights, switches, fans, input booleans: tap to toggle. */
export function ToggleControl(props: { item: ViewItem }) {
  const e = () => home.entities[props.item.id];
  const on = () => e()?.state === "on";
  const detail = () => {
    if (isUnavailable(e())) return t("unavailable");
    const b = e()?.attributes.brightness;
    if (on() && typeof b === "number") return `${Math.round((b / 255) * 100)} %`;
    return on() ? t("on") : t("off");
  };
  return (
    <button
      type="button"
      class="item"
      {...look(props.item)}
      data-on={on() ? "" : undefined}
      disabled={isUnavailable(e())}
      aria-pressed={on()}
      onClick={() => call(props.item.id, on() ? "turn_off" : "turn_on", undefined, { state: on() ? "off" : "on" })}
    >
      <span class="item-key"><Icon path={toggleIcon(props.item.id, on())} /></span>
      <span class="item-text">
        <span class="item-name">{nameOf(e(), props.item.id)}</span>
        <span class="item-detail">{detail()}</span>
      </span>
    </button>
  );
}

const OPENING = new Set(["door", "window", "opening", "garage_door"]);
const PRESENCE = new Set(["motion", "occupancy", "presence"]);

function sensorIcon(e: Entity | undefined) {
  const dc = e?.attributes.device_class as string | undefined;
  if (dc === "temperature") return icons.thermometer;
  if (dc === "humidity") return icons.humidity;
  if (dc === "power" || dc === "energy") return icons.flash;
  if (dc && OPENING.has(dc)) return e?.state === "on" ? icons.doorOpen : icons.doorClosed;
  if (dc && PRESENCE.has(dc)) return icons.motion;
  if (dc === "smoke" || dc === "gas" || dc === "carbon_monoxide") return icons.smoke;
  return icons.gauge;
}

/** Sensors and binary sensors: one reading, updated in place. */
export function SensorReading(props: { item: ViewItem }) {
  const e = () => home.entities[props.item.id];
  const value = () => {
    const ent = e();
    if (isUnavailable(ent)) return t("unavailable");
    if (domainOf(props.item.id) === "binary_sensor") {
      const dc = ent!.attributes.device_class as string | undefined;
      const on = ent!.state === "on";
      if (dc && OPENING.has(dc)) return on ? t("open") : t("closed");
      if (dc && PRESENCE.has(dc)) return on ? t("detected") : t("clear");
      return on ? t("on") : t("off");
    }
    const n = Number(ent!.state);
    const unit = ent!.attributes.unit_of_measurement as string | undefined;
    const text = Number.isFinite(n) ? formatNumber(n) : ent!.state;
    return unit ? `${text} ${unit}` : text;
  };
  const alert = () => domainOf(props.item.id) === "binary_sensor" && e()?.state === "on";
  return (
    <div class="item" {...look(props.item)} data-on={alert() ? "" : undefined}>
      <span class="item-key"><Icon path={sensorIcon(e())} /></span>
      <span class="item-text">
        <span class="item-name">{nameOf(e(), props.item.id)}</span>
        <span class="item-reading">{value()}</span>
      </span>
    </div>
  );
}

/** Scenes and scripts: tap to run, with a short confirmation. */
export function ActionControl(props: { item: ViewItem }) {
  const e = () => home.entities[props.item.id];
  const [done, setDone] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  return (
    <button
      type="button"
      class="action"
      {...look(props.item)}
      data-on={done() ? "" : undefined}
      disabled={isUnavailable(e()) && e()?.state !== "unknown"}
      onClick={() => {
        call(props.item.id, "turn_on");
        setDone(true);
        clearTimeout(timer);
        timer = setTimeout(() => setDone(false), 1200);
      }}
    >
      <Icon path={done() ? icons.check : domainOf(props.item.id) === "script" ? icons.play : icons.scene} class="size-5" />
      <span>{nameOf(e(), props.item.id)}</span>
      <Show when={done()}><span class="sr-only">{t("done")}</span></Show>
    </button>
  );
}

const STATE_TEXT: Record<string, "locked" | "unlocked" | "open" | "closed" | "armed" | "disarmed" | "triggered" | "opening" | "closing"> = {
  locked: "locked", unlocked: "unlocked", open: "open", closed: "closed", opening: "opening", closing: "closing",
  armed_home: "armed", armed_away: "armed", armed_night: "armed", armed_vacation: "armed", disarmed: "disarmed",
  triggered: "triggered",
};

/** Locks, covers, alarm panels: shown read-only for now (their services are not enabled yet). */
export function StateReading(props: { item: ViewItem }) {
  const e = () => home.entities[props.item.id];
  const value = () => {
    const ent = e();
    if (isUnavailable(ent)) return t("unavailable");
    const key = STATE_TEXT[ent!.state];
    return key ? t(key) : ent!.state;
  };
  const alert = () => ["unlocked", "open", "triggered"].includes(e()?.state ?? "");
  const icon = () => {
    switch (domainOf(props.item.id)) {
      case "lock": return e()?.state === "locked" ? icons.lock : icons.lockOpen;
      case "alarm_control_panel": return icons.shield;
      default: return e()?.state === "open" ? icons.doorOpen : icons.doorClosed;
    }
  };
  return (
    <div class="item" {...look(props.item)} data-on={alert() ? "" : undefined}>
      <span class="item-key"><Icon path={icon()} /></span>
      <span class="item-text">
        <span class="item-name">{nameOf(e(), props.item.id)}</span>
        <span class="item-reading">{value()}</span>
      </span>
    </div>
  );
}
