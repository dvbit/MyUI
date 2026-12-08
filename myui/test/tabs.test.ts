import { describe, expect, test } from "bun:test";
import type { Entity } from "../src/shared/entities";
import { defaultTabs, idsOf, parseTabs, type ResolveContext, resolveTab, slim, summarize } from "../src/shared/tabs";

const ent = (entity_id: string, attributes: Record<string, unknown> = {}, state = "off"): Entity => ({
  entity_id, state, attributes: { friendly_name: entity_id.split(".")[1], ...attributes }, last_changed: 0, last_updated: 0,
});

const ctx = (): ResolveContext => {
  const rows = [
    ent("light.kitchen"), ent("switch.coffee"), ent("climate.living"),
    ent("binary_sensor.front_door", { device_class: "door" }),
    ent("binary_sensor.hall_motion", { device_class: "motion" }),
    ent("sensor.kitchen_temp", { device_class: "temperature" }),
    ent("sensor.hidden_diag", { device_class: "temperature" }),
    ent("lock.front"), ent("scene.dinner"), ent("update.core"),
  ];
  return {
    entities: new Map(rows.map((r) => [r.entity_id, r])),
    areas: [{ area_id: "kitchen", name: "Cucina" }, { area_id: "living", name: "Soggiorno" }],
    labels: [{ label_id: "night", name: "Notte" }],
    entityAreas: { "light.kitchen": "kitchen", "switch.coffee": "kitchen", "sensor.kitchen_temp": "kitchen",
      "scene.dinner": "kitchen", "update.core": "kitchen", "climate.living": "living", "sensor.hidden_diag": "kitchen" },
    entityLabels: { "lock.front": ["night"], "light.kitchen": ["night"] },
    excluded: new Set(["sensor.hidden_diag"]),
  };
};

describe("resolveTab", () => {
  test("a room tab takes the area's shown entities, actions first, hidden ones left out", () => {
    const view = resolveTab({ id: "k", area: "kitchen" }, ctx());
    expect(view.sections.map((s) => s.items.map((i) => i.id))).toEqual([
      ["scene.dinner"],
      ["switch.coffee", "light.kitchen", "sensor.kitchen_temp"],
    ]);
    expect(view.sections[0]!.layout).toBe("row");
  });

  test("selectors match areas and labels by id or name, AND within, OR across", () => {
    const view = resolveTab({
      id: "night",
      sections: [
        { include: [{ label: "Notte", domain: "lock" }, { area: "Soggiorno" }] },
        { include: [{ label: "night" }], exclude: [{ domain: "lock" }] },
      ],
    }, ctx());
    expect(view.sections.map((s) => s.items.map((i) => i.id))).toEqual([["climate.living", "lock.front"], ["light.kitchen"]]);
  });

  test("listed entities come first, in order, with their design hints; unknown ones are skipped", () => {
    const view = resolveTab({
      id: "x",
      sections: [{ framed: true, layout: "hero", entities: [{ entity: "switch.coffee", framed: true, variant: "big" }, "light.nope", "light.kitchen"], include: [{ area: "kitchen", domain: "light" }] }],
    }, ctx());
    expect(view.sections).toEqual([{ layout: "hero", framed: true, items: [{ id: "switch.coffee", framed: true, variant: "big" }, { id: "light.kitchen" }] }]);
  });

  test("empty sections disappear", () => {
    expect(resolveTab({ id: "x", sections: [{ title: "None", include: [{ domain: "cover" }] }] }, ctx()).sections).toEqual([]);
  });

  test("default tabs: one per room, then safety and comfort", () => {
    const c = ctx();
    const tabs = defaultTabs(c.areas);
    expect(tabs.map((t) => t.id)).toEqual(["area-kitchen", "area-living", "safety", "comfort"]);
    expect(summarize(tabs[0]!, c.areas).title).toBe("Cucina");
    const safety = resolveTab(tabs[2]!, c);
    expect([...idsOf(safety)]).toEqual(["lock.front", "binary_sensor.front_door", "binary_sensor.hall_motion"]);
  });
});

test("parseTabs keeps good tabs and reports bad ones", () => {
  const { tabs, errors } = parseTabs({ tabs: [{ id: "a", area: "k" }, { title: "no id" }, { id: "a", area: "x" }, { id: "b" }] });
  expect(tabs.map((t) => t.id)).toEqual(["a"]);
  expect(errors).toHaveLength(3);
  expect(parseTabs("nope").errors).toHaveLength(1);
});

test("slim keeps only the attributes a screen uses", () => {
  const e = ent("light.a", { brightness: 10, entity_picture: "/x.png", effect_list: ["a", "b"] });
  expect(slim(e).attributes).toEqual({ friendly_name: "a", brightness: 10 });
});
