import { expect, test } from "bun:test";
import { isAllowedCall } from "../src/shared/protocol";

const call = (domain: string, service: string, entity_id: string) => ({ t: "call" as const, id: 1, domain, service, entity_id });

test("only allowed services on matching entities pass", () => {
  expect(isAllowedCall(call("light", "turn_on", "light.kitchen"))).toBe(true);
  expect(isAllowedCall(call("climate", "set_temperature", "climate.living_room"))).toBe(true);
  expect(isAllowedCall(call("light", "turn_on", "switch.kitchen"))).toBe(false);
  expect(isAllowedCall(call("lock", "unlock", "lock.front_door"))).toBe(false);
  expect(isAllowedCall(call("homeassistant", "restart", "homeassistant.x"))).toBe(false);
  expect(isAllowedCall(call("light", "turn_on", "light.a, light.b"))).toBe(false);
});
