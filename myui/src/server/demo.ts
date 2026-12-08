/** Built-in demo home, for development and previews without Home Assistant (MYUI_DEMO=1). */
import type { CompressedState, EntitiesMessage } from "../shared/entities";
import type { Registries, Source } from "./source";

const now = () => Date.now() / 1000;

const AREAS = [
  { area_id: "living_room", name: "Soggiorno" },
  { area_id: "kitchen", name: "Cucina" },
  { area_id: "bedroom", name: "Camera" },
];

function initial(): Record<string, CompressedState> {
  const t = now();
  const e = (s: string, a: Record<string, unknown>): CompressedState => ({ s, a, lc: t });
  return {
    "light.living_room": e("on", { friendly_name: "Living room lamp", brightness: 184, supported_color_modes: ["brightness"] }),
    "light.kitchen": e("off", { friendly_name: "Kitchen spots", supported_color_modes: ["brightness"] }),
    "light.bedroom": e("off", { friendly_name: "Bedside", supported_color_modes: ["brightness"] }),
    "switch.coffee": e("off", { friendly_name: "Coffee machine" }),
    "fan.bedroom": e("off", { friendly_name: "Ceiling fan" }),
    "climate.living_room": e("heat", {
      friendly_name: "Thermostat", current_temperature: 20.4, temperature: 21.5,
      min_temp: 7, max_temp: 30, target_temp_step: 0.5, hvac_modes: ["off", "heat"], hvac_action: "heating",
    }),
    "sensor.living_room_temperature": e("20.4", { friendly_name: "Temperature", unit_of_measurement: "°C", device_class: "temperature" }),
    "sensor.living_room_humidity": e("48", { friendly_name: "Humidity", unit_of_measurement: "%", device_class: "humidity" }),
    "sensor.power": e("412", { friendly_name: "House power", unit_of_measurement: "W", device_class: "power" }),
    "binary_sensor.front_door": e("off", { friendly_name: "Front door", device_class: "door" }),
    "binary_sensor.kitchen_window": e("on", { friendly_name: "Kitchen window", device_class: "window" }),
    "binary_sensor.hall_motion": e("off", { friendly_name: "Hall motion", device_class: "motion" }),
    "binary_sensor.kitchen_smoke": e("off", { friendly_name: "Smoke detector", device_class: "smoke" }),
    "lock.front_door": e("locked", { friendly_name: "Front door lock" }),
    "alarm_control_panel.home": e("armed_home", { friendly_name: "Alarm" }),
    "sensor.bedroom_temperature": e("18.9", { friendly_name: "Temperature", unit_of_measurement: "°C", device_class: "temperature" }),
    "scene.movie": e("2026-12-07T20:00:00+00:00", { friendly_name: "Movie night" }),
    "scene.good_night": e("2026-12-07T23:00:00+00:00", { friendly_name: "Good night" }),
    "script.all_off": e("off", { friendly_name: "All off" }),
  };
}

const ENTITY_AREAS: Record<string, string> = {
  "light.living_room": "living_room", "climate.living_room": "living_room",
  "sensor.living_room_temperature": "living_room", "sensor.living_room_humidity": "living_room",
  "light.kitchen": "kitchen", "switch.coffee": "kitchen",
  "light.bedroom": "bedroom", "fan.bedroom": "bedroom", "sensor.bedroom_temperature": "bedroom",
  "binary_sensor.kitchen_window": "kitchen", "binary_sensor.kitchen_smoke": "kitchen",
  "scene.movie": "living_room",
};

const LABELS = [{ label_id: "night", name: "Notte" }];
const ENTITY_LABELS: Record<string, string[]> = {
  "light.bedroom": ["night"], "lock.front_door": ["night"], "scene.good_night": ["night"], "alarm_control_panel.home": ["night"],
};

export class DemoSource implements Source {
  private states = initial();
  private entitiesCb: (msg: EntitiesMessage, full: boolean) => void = () => {};
  private registriesCb: (r: Registries) => void = () => {};
  private connectionCb: (c: boolean) => void = () => {};

  onEntities(cb: (msg: EntitiesMessage, full: boolean) => void) { this.entitiesCb = cb; }
  onRegistries(cb: (r: Registries) => void) { this.registriesCb = cb; }
  onConnection(cb: (c: boolean) => void) { this.connectionCb = cb; }
  language() { return "it"; }

  start() {
    this.entitiesCb({ a: this.states }, true);
    this.registriesCb({ areas: AREAS, labels: LABELS, entityAreas: ENTITY_AREAS, entityLabels: ENTITY_LABELS, excluded: [] });
    this.connectionCb(true);
    // A drifting power reading, so the live path is visible.
    setInterval(() => {
      const w = Math.round(380 + Math.random() * 120);
      this.change("sensor.power", { s: String(w) });
    }, 2000);
  }

  async callService(domain: string, service: string, id: string, data: Record<string, unknown> = {}) {
    await Bun.sleep(60); // pretend round trip
    const cur = this.states[id];
    if (!cur) throw new Error(`unknown entity ${id}`);
    if (domain === "scene" || domain === "script") {
      this.change(id, { s: new Date().toISOString() });
      if (id === "script.all_off") {
        for (const other of Object.keys(this.states)) {
          if (/^(light|switch|fan)\./.test(other) && this.states[other]!.s === "on") this.change(other, { s: "off" });
        }
      }
      return;
    }
    if (domain === "climate") {
      if (service === "set_temperature" && typeof data.temperature === "number") {
        this.change(id, { a: { temperature: data.temperature } });
      } else if (service === "set_hvac_mode" && typeof data.hvac_mode === "string") {
        this.change(id, { s: data.hvac_mode, a: { hvac_action: data.hvac_mode === "off" ? "off" : "heating" } });
      }
      return;
    }
    const on = service === "turn_on" || (service === "toggle" && cur.s !== "on");
    const attrs = domain === "light" ? { brightness: on ? (data.brightness as number | undefined) ?? 200 : undefined } : undefined;
    this.change(id, { s: on ? "on" : "off", ...(attrs ? { a: attrs } : {}) });
  }

  private change(id: string, plus: { s?: string; a?: Record<string, unknown> }) {
    const cur = this.states[id]!;
    const t = now();
    const a = { ...cur.a, ...plus.a };
    const s = plus.s ?? cur.s;
    this.states[id] = { s, a, lc: s !== cur.s ? t : cur.lc, lu: t };
    this.entitiesCb({ c: { [id]: { "+": { ...plus, ...(s !== cur.s ? { lc: t } : { lu: t }) } } } }, false);
  }
}
