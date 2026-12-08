import { describe, expect, test } from "bun:test";
import { applyDiff, decodeAdd, type Entity, foldMessage } from "../src/shared/entities";

const lamp = (): Entity => decodeAdd("light.lamp", { s: "off", a: { friendly_name: "Lamp" }, lc: 100 });

describe("subscribe_entities reducer", () => {
  test("decodes an add, defaulting last_updated to last_changed", () => {
    expect(lamp()).toEqual({
      entity_id: "light.lamp", state: "off", attributes: { friendly_name: "Lamp" }, last_changed: 100, last_updated: 100,
    });
  });

  test("applies state and attribute changes without mutating the previous row", () => {
    const prev = lamp();
    const next = applyDiff(prev, { "+": { s: "on", a: { brightness: 200 }, lc: 200 } });
    expect(next).not.toBe(prev);
    expect(next.state).toBe("on");
    expect(next.attributes).toEqual({ friendly_name: "Lamp", brightness: 200 });
    expect(next.last_changed).toBe(200);
    expect(prev.state).toBe("off");
  });

  test("removes attributes listed under '-'", () => {
    const prev = applyDiff(lamp(), { "+": { a: { brightness: 10 } } });
    expect(applyDiff(prev, { "-": { a: ["brightness"] } }).attributes).toEqual({ friendly_name: "Lamp" });
  });

  test("keeps the same object when nothing visible changed", () => {
    const prev = lamp();
    expect(applyDiff(prev, { "+": { a: { friendly_name: "Lamp" } } })).toBe(prev);
  });

  test("folds a burst into one change per entity", () => {
    const rows = new Map([["light.lamp", lamp()]]);
    const changes = new Map();
    foldMessage({ c: { "light.lamp": { "+": { s: "on", lc: 1 } } } }, (id) => rows.get(id), changes);
    foldMessage({ c: { "light.lamp": { "+": { a: { brightness: 50 } } } } }, (id) => rows.get(id), changes);
    expect(changes.size).toBe(1);
    expect(changes.get("light.lamp")).toMatchObject({ state: "on", attributes: { brightness: 50 } });
  });

  test("records removals as null and ignores diffs for unknown entities", () => {
    const changes = foldMessage({ r: ["light.gone"], c: { "light.ghost": { "+": { s: "on" } } } }, () => undefined, new Map());
    expect([...changes]).toEqual([["light.gone", null]]);
  });
});
