import type { EntitiesMessage } from "../shared/entities";
import type { Area } from "../shared/protocol";

export interface Registries {
  areas: Area[];
  entityAreas: Record<string, string>;
  excluded: string[];
}

/** Where live state comes from: Home Assistant, or the built-in demo. */
export interface Source {
  /** First message after (re)subscribing has `full: true` and lists every entity. */
  onEntities(cb: (msg: EntitiesMessage, full: boolean) => void): void;
  onRegistries(cb: (r: Registries) => void): void;
  onConnection(cb: (connected: boolean) => void): void;
  language(): string | null;
  callService(domain: string, service: string, entityId: string, data?: Record<string, unknown>): Promise<void>;
  start(): void;
}
