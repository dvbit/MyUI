/**
 * Thermostat: a dial. The ring runs from the lowest to the highest target
 * (cool to warm colours); drag the knob, tap the ring, or use the arrow keys.
 * The new target shows at once and is sent when the finger lifts (keys: after
 * a short pause). Below: the current temperature and an on/off switch.
 */
import { createSignal, onCleanup, Show } from "solid-js";
import { isUnavailable, look, nameOf } from "./controls";
import { formatNumber, t } from "./i18n";
import { call, home } from "./store";
import type { ViewItem } from "../shared/tabs";
import { fractionAt, snap, START, SWEEP } from "./dial-math";

export function ClimateControl(props: { item: ViewItem }) {
  const id = () => props.item.id;
  const e = () => home.entities[id()];
  const attr = <T,>(k: string) => e()?.attributes[k] as T | undefined;
  const min = () => attr<number>("min_temp") ?? 7;
  const max = () => attr<number>("max_temp") ?? 35;
  const step = () => attr<number>("target_temp_step") ?? 0.5;
  const [draft, setDraft] = createSignal<number | null>(null);
  const target = () => draft() ?? attr<number>("temperature");
  const off = () => e()?.state === "off";
  const disabled = () => isUnavailable(e());
  const fraction = () => {
    const v = target();
    return v === undefined ? 0 : (v - min()) / (max() - min() || 1);
  };
  const knobAngle = () => ((START + SWEEP * fraction()) * Math.PI) / 180;

  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  const commit = () => {
    clearTimeout(timer);
    const v = draft();
    if (v === null) return;
    if (v !== attr<number>("temperature")) {
      call(id(), "set_temperature", { temperature: v }, { attributes: { temperature: v } });
    }
    setDraft(null);
  };

  let dial!: HTMLDivElement;
  let dragging = false;
  const valueAt = (ev: PointerEvent) => {
    const r = dial.getBoundingClientRect();
    const dx = ev.clientX - (r.left + r.width / 2);
    const dy = ev.clientY - (r.top + r.height / 2);
    const angle = (Math.atan2(dx, -dy) * 180) / Math.PI;
    return snap(min() + fractionAt(angle) * (max() - min()), min(), max(), step());
  };
  const onDown = (ev: PointerEvent) => {
    if (disabled() || ev.button > 0) return;
    // Only the ring is grabbed; the centre stays free for scrolling.
    const r = dial.getBoundingClientRect();
    const dist = Math.hypot(ev.clientX - (r.left + r.width / 2), ev.clientY - (r.top + r.height / 2));
    if (dist < r.width * 0.3) return;
    dragging = true;
    dial.setPointerCapture(ev.pointerId);
    clearTimeout(timer);
    setDraft(valueAt(ev));
    ev.preventDefault();
  };
  const onMove = (ev: PointerEvent) => {
    if (dragging) setDraft(valueAt(ev));
  };
  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    commit();
  };
  const onKey = (ev: KeyboardEvent) => {
    const delta = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 4, PageDown: -4 }[ev.key];
    let next: number | undefined;
    if (delta) next = snap((target() ?? min()) + delta * step(), min(), max(), step());
    else if (ev.key === "Home") next = min();
    else if (ev.key === "End") next = max();
    if (next === undefined || disabled()) return;
    ev.preventDefault();
    setDraft(next);
    clearTimeout(timer);
    timer = setTimeout(commit, 700);
  };

  /** Off sends "off"; on goes back to the first mode the thermostat offers that isn't off. */
  const togglePower = () => {
    if (off()) {
      const modes = attr<string[]>("hvac_modes") ?? [];
      const mode = ["heat", "heat_cool", "auto", "cool"].find((m) => modes.includes(m)) ?? modes.find((m) => m !== "off");
      if (mode) call(id(), "set_hvac_mode", { hvac_mode: mode }, { state: mode });
      else call(id(), "turn_on", undefined, { state: "heat" });
    } else {
      call(id(), "set_hvac_mode", { hvac_mode: "off" }, { state: "off" });
    }
  };

  const action = () => {
    const a = attr<string>("hvac_action");
    if (disabled()) return t("unavailable");
    if (a === "heating") return t("heating");
    if (a === "cooling") return t("cooling");
    if (off()) return t("off");
    return t("idle");
  };
  const active = () => ["heating", "cooling"].includes(attr<string>("hvac_action") ?? "");
  const fmt = (n: number | undefined) => (n === undefined ? "–" : `${formatNumber(n)} °C`);

  return (
    <div
      class="item item-wide thermostat"
      {...look(props.item)}
      data-on={active() ? "" : undefined}
      data-off={off() ? "" : undefined}
    >
      <div class="thermostat-head">
        <span class="item-name">{nameOf(e(), id())}</span>
        <span class="item-detail">{action()}</span>
      </div>

      <div
        ref={dial}
        class="dial"
        role="slider"
        tabindex={disabled() ? -1 : 0}
        aria-label={`${t("targetTemp")}, ${nameOf(e(), id())}`}
        aria-valuemin={min()}
        aria-valuemax={max()}
        aria-valuenow={target()}
        aria-valuetext={fmt(target())}
        aria-disabled={disabled() || undefined}
        style={{ "--dial-sweep": `${SWEEP * fraction()}deg` }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={onKey}
        onBlur={commit}
      >
        <div class="dial-ring" />
        <div class="dial-face">
          <span class="dial-label">{t("target")}</span>
          <span class="dial-value">{fmt(target())}</span>
        </div>
        <Show when={target() !== undefined}>
          <span
            class="dial-knob"
            style={{
              left: `${50 + 48 * Math.sin(knobAngle())}%`,
              top: `${50 - 48 * Math.cos(knobAngle())}%`,
            }}
          />
        </Show>
      </div>

      <div class="thermostat-foot">
        <div class="thermostat-current">
          <span class="item-detail">{t("currentTemp")}</span>
          <span class="item-reading">{fmt(attr<number>("current_temperature"))}</span>
        </div>
        <label class="switch-field">
          <span class="item-detail">{t("power")}</span>
          <button
            type="button"
            role="switch"
            class="switch"
            aria-checked={!off()}
            aria-label={`${t("power")}, ${nameOf(e(), id())}`}
            disabled={disabled()}
            onClick={togglePower}
          >
            <span class="switch-thumb" />
          </button>
        </label>
      </div>
    </div>
  );
}
