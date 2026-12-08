import { describe, expect, test } from "bun:test";
import { FLUSH_MS, Hub } from "../src/server/hub";
import { type Screen, Views } from "../src/server/views";
import type { ServerMessage } from "../src/shared/protocol";

function setup() {
  let views!: Views;
  const hub = new Hub((ev) => {
    if (ev.t === "patch") views.patch(ev.upsert, ev.remove, ev.structural);
    if (ev.t === "registries") views.refresh();
  });
  views = new Views(hub);
  hub.ingest({
    a: {
      "light.kitchen": { s: "off", a: { friendly_name: "Kitchen", entity_picture: "/big.png" } },
      "light.bed": { s: "off" },
      "binary_sensor.door": { s: "off", a: { device_class: "door" } },
    },
  }, true);
  hub.setRegistries({
    areas: [{ area_id: "kitchen", name: "Cucina" }, { area_id: "bed", name: "Camera" }],
    labels: [], entityLabels: {}, excluded: [],
    entityAreas: { "light.kitchen": "kitchen", "light.bed": "bed" },
  });
  const screen = (): Screen & { got: ServerMessage[] } => {
    const got: ServerMessage[] = [];
    const s = { got, send: (m: ServerMessage) => got.push(m) };
    views.add(s);
    return s;
  };
  return { hub, views, screen };
}

const tick = () => Bun.sleep(FLUSH_MS + 10);

describe("Views", () => {
  test("opening a tab sends only its entities, trimmed", () => {
    const { views, screen } = setup();
    const s = screen();
    views.open(s, "area-kitchen");
    expect(s.got).toHaveLength(1);
    const v = s.got[0] as Extract<ServerMessage, { t: "view" }>;
    expect(v.view.id).toBe("area-kitchen");
    expect(v.entities.map((e) => e.entity_id)).toEqual(["light.kitchen"]);
    expect(v.entities[0]!.attributes).toEqual({ friendly_name: "Kitchen" });
  });

  test("patches reach only screens whose tab shows the entity", async () => {
    const { hub, views, screen } = setup();
    const a = screen();
    const b = screen();
    views.open(a, "area-kitchen");
    views.open(b, "area-bed");
    a.got.length = b.got.length = 0;
    hub.ingest({ c: { "light.kitchen": { "+": { s: "on" } } } }, false);
    await tick();
    expect(a.got).toEqual([{ t: "patch", tab: "area-kitchen", upsert: [expect.objectContaining({ entity_id: "light.kitchen", state: "on" })], remove: [] }]);
    expect(b.got).toEqual([]);
  });

  test("changes to attributes a screen doesn't use are not sent", async () => {
    const { hub, views, screen } = setup();
    const a = screen();
    views.open(a, "area-kitchen");
    a.got.length = 0;
    hub.ingest({ c: { "light.kitchen": { "+": { a: { entity_picture: "/other.png" } } } } }, false);
    await tick();
    expect(a.got).toEqual([]);
  });

  test("switching tab swaps the subscription", async () => {
    const { hub, views, screen } = setup();
    const a = screen();
    views.open(a, "area-kitchen");
    views.open(a, "safety");
    a.got.length = 0;
    hub.ingest({ c: { "light.kitchen": { "+": { s: "on" } }, "binary_sensor.door": { "+": { s: "on" } } } }, false);
    await tick();
    expect(a.got).toHaveLength(1);
    expect((a.got[0] as Extract<ServerMessage, { t: "patch" }>).upsert.map((e) => e.entity_id)).toEqual(["binary_sensor.door"]);
  });

  test("a screen may only control what its tab shows", () => {
    const { views, screen } = setup();
    const a = screen();
    expect(views.allows(a, "light.kitchen")).toBe(false);
    views.open(a, "area-kitchen");
    expect(views.allows(a, "light.kitchen")).toBe(true);
    expect(views.allows(a, "light.bed")).toBe(false);
  });

  test("a new entity in a shown room resends the view", async () => {
    const { hub, views, screen } = setup();
    const a = screen();
    views.open(a, "area-kitchen");
    hub.setRegistries({ ...hub.registries, entityAreas: { ...hub.registries.entityAreas, "switch.kettle": "kitchen" } });
    a.got.length = 0;
    hub.ingest({ a: { "switch.kettle": { s: "off" } } }, false);
    await tick();
    const view = a.got.find((m) => m.t === "view") as Extract<ServerMessage, { t: "view" }>;
    expect(view.entities.map((e) => e.entity_id).sort()).toEqual(["light.kitchen", "switch.kettle"]);
  });

  test("tabs from a file replace the defaults, and screens on a removed tab move", () => {
    const { views, screen } = setup();
    const a = screen();
    views.open(a, "area-bed");
    a.got.length = 0;
    views.setConfig([{ id: "lights", title: "Luci", sections: [{ include: [{ domain: "light" }] }] }]);
    expect(a.got[0]).toEqual({ t: "tabs", tabs: [{ id: "lights", title: "Luci" }] });
    const view = a.got[1] as Extract<ServerMessage, { t: "view" }>;
    expect(view.view.id).toBe("lights");
    expect(view.entities).toHaveLength(2);
  });
});
