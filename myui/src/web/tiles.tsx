import { createSignal, onCleanup, Show } from "solid-js";
import { domainOf, type Entity } from "../shared/entities";
import { Icon, icons } from "./icons";
import { formatNumber, t } from "./i18n";
import { call, home } from "./store";

const nameOf = (e: Entity | undefined, id: string) =>
  (e?.attributes.friendly_name as string | undefined) ?? id.split(".")[1]!.replaceAll("_", " ");

const isUnavailable = (e: Entity | undefined) => !e || e.state === "unavailable" || e.state === "unknown";

function toggleIcon(id: string, on: boolean) {
  switch (domainOf(id)) {
    case "light": return on ? icons.lightOn : icons.lightOff;
    case "fan": return icons.fan;
    case "input_boolean": return icons.toggle;
    default: return icons.plug;
  }
}

/** Lights, switches, fans, input booleans: tap to toggle. */
export function ToggleTile(props: { id: string }) {
  const e = () => home.entities[props.id];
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
      class="tile"
      data-on={on() ? "" : undefined}
      disabled={isUnavailable(e())}
      aria-pressed={on()}
      onClick={() => call(props.id, on() ? "turn_off" : "turn_on", undefined, { state: on() ? "off" : "on" })}
    >
      <span class="tile-key"><Icon path={toggleIcon(props.id, on())} /></span>
      <span class="tile-text">
        <span class="tile-name">{nameOf(e(), props.id)}</span>
        <span class="tile-detail">{detail()}</span>
      </span>
    </button>
  );
}

/** Thermostats: current reading, target with a stepper. Taps are combined before sending. */
export function ClimateTile(props: { id: string }) {
  const e = () => home.entities[props.id];
  const attr = <T,>(k: string) => e()?.attributes[k] as T | undefined;
  const [draft, setDraft] = createSignal<number | null>(null);
  const target = () => draft() ?? attr<number>("temperature");
  const step = () => attr<number>("target_temp_step") ?? 0.5;
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));

  const nudge = (dir: 1 | -1) => {
    const cur = target();
    if (cur === undefined) return;
    const min = attr<number>("min_temp") ?? 7;
    const max = attr<number>("max_temp") ?? 35;
    const next = Math.min(max, Math.max(min, Math.round((cur + dir * step()) / step()) * step()));
    setDraft(next);
    clearTimeout(timer);
    timer = setTimeout(() => {
      call(props.id, "set_temperature", { temperature: next }, { attributes: { temperature: next } });
      setDraft(null);
    }, 600);
  };

  const action = () => {
    const a = attr<string>("hvac_action");
    if (a === "heating") return t("heating");
    if (a === "cooling") return t("cooling");
    if (e()?.state === "off") return t("off");
    return t("idle");
  };
  const active = () => ["heating", "cooling"].includes(attr<string>("hvac_action") ?? "");

  return (
    <div class="tile tile-wide" data-on={active() ? "" : undefined}>
      <span class="tile-key"><Icon path={icons.climate} /></span>
      <span class="tile-text">
        <span class="tile-name">{nameOf(e(), props.id)}</span>
        <span class="tile-detail">{isUnavailable(e()) ? t("unavailable") : action()}</span>
      </span>
      <span class="tile-value">
        {formatNumber(attr<number>("current_temperature") ?? NaN)}°
      </span>
      <div class="stepper" role="group" aria-label={t("target")}>
        <button type="button" class="step" aria-label={t("lower")} onClick={() => nudge(-1)} disabled={isUnavailable(e())}>
          <Icon path={icons.minus} class="size-5" />
        </button>
        <span class="step-value">{target() === undefined ? "–" : `${formatNumber(target()!)}°`}</span>
        <button type="button" class="step" aria-label={t("raise")} onClick={() => nudge(1)} disabled={isUnavailable(e())}>
          <Icon path={icons.plus} class="size-5" />
        </button>
      </div>
    </div>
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
  return icons.gauge;
}

/** Sensors and binary sensors: one reading, updated in place. */
export function SensorTile(props: { id: string }) {
  const e = () => home.entities[props.id];
  const value = () => {
    const ent = e();
    if (isUnavailable(ent)) return t("unavailable");
    if (domainOf(props.id) === "binary_sensor") {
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
  const alert = () => domainOf(props.id) === "binary_sensor" && e()?.state === "on";
  return (
    <div class="tile" data-on={alert() ? "" : undefined}>
      <span class="tile-key"><Icon path={sensorIcon(e())} /></span>
      <span class="tile-text">
        <span class="tile-name">{nameOf(e(), props.id)}</span>
        <span class="tile-reading">{value()}</span>
      </span>
    </div>
  );
}

/** Scenes and scripts: tap to run, with a short confirmation. */
export function SceneTile(props: { id: string }) {
  const e = () => home.entities[props.id];
  const [done, setDone] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  return (
    <button
      type="button"
      class="chip-action"
      data-on={done() ? "" : undefined}
      disabled={isUnavailable(e()) && e()?.state !== "unknown"}
      onClick={() => {
        call(props.id, "turn_on");
        setDone(true);
        clearTimeout(timer);
        timer = setTimeout(() => setDone(false), 1200);
      }}
    >
      <Icon path={done() ? icons.check : domainOf(props.id) === "script" ? icons.play : icons.scene} class="size-5" />
      <span>{nameOf(e(), props.id)}</span>
      <Show when={done()}><span class="sr-only">{t("done")}</span></Show>
    </button>
  );
}
