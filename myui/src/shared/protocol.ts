/** Messages between the MyUI server and a screen, over /api/live. */
import type { Entity } from "./entities";
import type { TabSummary, TabView } from "./tabs";

export type { Area } from "./tabs";

export interface User {
  id: string | null;
  name: string | null;
  displayName: string | null;
}

/** Server to screen. A screen only ever receives entities of the tab it shows. */
export type ServerMessage =
  | { t: "hello"; user: User; haLanguage: string | null; tabs: TabSummary[] }
  /** The tab list changed (tabs file edited, rooms renamed…). */
  | { t: "tabs"; tabs: TabSummary[] }
  /** Full picture of the shown tab: its layout and every entity in it. */
  | { t: "view"; view: TabView; entities: Entity[] }
  /** Live changes to entities of the shown tab. */
  | { t: "patch"; tab: string; upsert: Entity[]; remove: string[] }
  | { t: "ha"; connected: boolean }
  | { t: "result"; id: number; ok: boolean; error?: string };

/** Screen to server. */
export type ClientMessage =
  /** Show this tab: from now on, only its entities are sent. */
  | { t: "open"; tab: string }
  | {
      t: "call";
      id: number;
      domain: string;
      service: string;
      entity_id: string;
      data?: Record<string, unknown>;
    };

export type CallMessage = Extract<ClientMessage, { t: "call" }>;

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

export function isAllowedCall(msg: CallMessage): boolean {
  if (!/^[a-z_]+\.[a-z0-9_]+$/.test(msg.entity_id)) return false;
  if (!msg.entity_id.startsWith(`${msg.domain}.`)) return false;
  return ALLOWED_SERVICES[msg.domain]?.includes(msg.service) ?? false;
}
