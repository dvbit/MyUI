/** Messages between the MyUI server and a screen, over /api/live. */
import type { Entity } from "./entities";

export interface Area {
  area_id: string;
  name: string;
}

export interface User {
  id: string | null;
  name: string | null;
  displayName: string | null;
}

/** Server to screen. */
export type ServerMessage =
  | {
      t: "hello";
      user: User;
      haLanguage: string | null;
      entities: Entity[];
      areas: Area[];
      /** entity_id -> area_id, from the entity and device registries. */
      entityAreas: Record<string, string>;
      /** Hidden, disabled, config and diagnostic entities: not shown as tiles. */
      excluded: string[];
    }
  | { t: "patch"; upsert: Entity[]; remove: string[] }
  | { t: "areas"; areas: Area[]; entityAreas: Record<string, string>; excluded: string[] }
  | { t: "ha"; connected: boolean }
  | { t: "result"; id: number; ok: boolean; error?: string };

/** Screen to server. */
export type ClientMessage = {
  t: "call";
  id: number;
  domain: string;
  service: string;
  entity_id: string;
  data?: Record<string, unknown>;
};

/** Services a screen may call in v1, per domain. Everything else is refused. */
export const ALLOWED_SERVICES: Record<string, readonly string[]> = {
  light: ["turn_on", "turn_off", "toggle"],
  switch: ["turn_on", "turn_off", "toggle"],
  input_boolean: ["turn_on", "turn_off", "toggle"],
  fan: ["turn_on", "turn_off", "toggle"],
  climate: ["set_temperature", "set_hvac_mode", "turn_on", "turn_off"],
  scene: ["turn_on"],
  script: ["turn_on"],
};

export function isAllowedCall(msg: ClientMessage): boolean {
  if (!/^[a-z_]+\.[a-z0-9_]+$/.test(msg.entity_id)) return false;
  if (!msg.entity_id.startsWith(`${msg.domain}.`)) return false;
  return ALLOWED_SERVICES[msg.domain]?.includes(msg.service) ?? false;
}
