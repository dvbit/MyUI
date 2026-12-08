import { describe, expect, test } from "bun:test";
import type { ServerMessage } from "../src/shared/protocol";
import { FLUSH_MS, Hub } from "../src/server/hub";

const collect = () => {
  const sent: ServerMessage[] = [];
  return { sent, hub: new Hub((m) => sent.push(m)) };
};

describe("Hub", () => {
  test("a full snapshot is applied at once and drops entities HA no longer has", () => {
    const { hub, sent } = collect();
    hub.ingest({ a: { "light.a": { s: "on" }, "light.b": { s: "off" } } }, true);
    hub.ingest({ a: { "light.a": { s: "on" } } }, true);
    expect([...hub.entities.keys()]).toEqual(["light.a"]);
    expect(sent.at(-1)).toEqual({ t: "patch", upsert: [], remove: ["light.b"] });
  });

  test("updates within one frame go out as a single patch", async () => {
    const { hub, sent } = collect();
    hub.ingest({ a: { "sensor.p": { s: "1" } } }, true);
    sent.length = 0;
    for (let i = 2; i <= 10; i++) hub.ingest({ c: { "sensor.p": { "+": { s: String(i) } } } }, false);
    expect(sent).toHaveLength(0);
    await Bun.sleep(FLUSH_MS + 10);
    expect(sent).toHaveLength(1);
    const patch = sent[0] as Extract<ServerMessage, { t: "patch" }>;
    expect(patch.upsert.map((e) => e.state)).toEqual(["10"]);
  });

  test("no patch is sent when nothing changed", async () => {
    const { hub, sent } = collect();
    hub.ingest({ a: { "light.a": { s: "on", a: { x: 1 } } } }, true);
    sent.length = 0;
    hub.ingest({ c: { "light.a": { "+": { a: { x: 1 } } } } }, false);
    await Bun.sleep(FLUSH_MS + 10);
    expect(sent).toHaveLength(0);
  });
});
