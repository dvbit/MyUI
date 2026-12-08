/** Pure maths of the thermostat dial, kept apart so it can be tested. */

/** The ring starts at 7 o'clock and sweeps 300° clockwise to 5 o'clock. */
export const START = 210;
export const SWEEP = 300;

/** Angle (degrees clockwise from 12 o'clock) to a 0..1 position on the ring. */
export function fractionAt(angle: number): number {
  const rel = (((angle - START) % 360) + 360) % 360;
  if (rel <= SWEEP) return rel / SWEEP;
  return rel > SWEEP + (360 - SWEEP) / 2 ? 0 : 1; // in the gap: the nearer end
}

export function snap(value: number, min: number, max: number, step: number): number {
  const v = Math.round((value - min) / step) * step + min;
  return Math.min(max, Math.max(min, Math.round(v * 100) / 100));
}

