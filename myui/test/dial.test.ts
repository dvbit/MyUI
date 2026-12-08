import { expect, test } from "bun:test";

// Pure dial maths (climate.tsx itself needs the store and a Web Worker).
const { fractionAt, snap } = await import("../src/web/dial-math");

test("ring angles map to positions, the gap snaps to the nearer end", () => {
  expect(fractionAt(210)).toBe(0); // 7 o'clock: lowest
  expect(fractionAt(0)).toBeCloseTo(0.5); // 12 o'clock: middle
  expect(fractionAt(150)).toBe(1); // 5 o'clock: highest
  expect(fractionAt(170)).toBe(1);
  expect(fractionAt(190)).toBe(0);
  expect(fractionAt(-150)).toBe(0); // same as 210
});

test("values snap to the thermostat's step and range", () => {
  expect(snap(21.26, 7, 35, 0.5)).toBe(21.5);
  expect(snap(3, 7, 35, 0.5)).toBe(7);
  expect(snap(40, 7, 35, 0.5)).toBe(35);
  expect(snap(20.04, 7, 30, 0.1)).toBe(20);
});
