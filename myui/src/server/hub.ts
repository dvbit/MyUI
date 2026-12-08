/**
 * Keeps the live state of the home and fans it out to every open screen.
 * One upstream connection, any number of screens. Updates arriving within one
 * frame (16 ms) are folded together and sent as a single patch.
 */
import { type Changes, type EntitiesMessage, type Entity, foldMessage } from "../shared/entities";
import type { Registries } from "./source";

/** What the hub tells the screens layer. Patches carry full rows; views trim and filter them. */
export type HubEvent =
  /** `structural`: entities appeared, vanished or changed class, so tabs may pick differently. */
  | { t: "patch"; upsert: Entity[]; remove: string[]; structural: boolean }
  | { t: "registries" }
  | { t: "ha"; connected: boolean };

export const FLUSH_MS = 16;

export class Hub {
  readonly entities = new Map<string, Entity>();
  registries: Registries = { areas: [], labels: [], entityAreas: {}, entityLabels: {}, excluded: [] };
  connected = false;
  private pending: Changes = new Map();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private broadcast: (event: HubEvent) => void) {}

  ingest(msg: EntitiesMessage, full: boolean) {
    if (full) {
      // A fresh subscription lists every entity: anything we know that it lacks is gone.
      this.flush();
      const fresh = foldMessage(msg, () => undefined, new Map());
      for (const id of this.entities.keys()) if (!fresh.has(id)) fresh.set(id, null);
      this.pending = fresh;
      this.flush();
      return;
    }
    foldMessage(msg, (id) => this.entities.get(id), this.pending);
    this.timer ??= setTimeout(() => this.flush(), FLUSH_MS);
  }

  setRegistries(r: Registries) {
    this.registries = r;
    this.broadcast({ t: "registries" });
  }

  setConnected(connected: boolean) {
    this.connected = connected;
    this.broadcast({ t: "ha", connected });
  }

  flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.pending.size === 0) return;
    const upsert: Entity[] = [];
    const remove: string[] = [];
    let structural = false;
    for (const [id, row] of this.pending) {
      if (row) {
        const prev = this.entities.get(id);
        if (prev && (prev === row || sameEntity(prev, row))) continue;
        if (!prev || prev.attributes.device_class !== row.attributes.device_class) structural = true;
        this.entities.set(id, row);
        upsert.push(row);
      } else if (this.entities.delete(id)) {
        remove.push(id);
      }
    }
    this.pending = new Map();
    if (remove.length) structural = true;
    if (upsert.length || remove.length) this.broadcast({ t: "patch", upsert, remove, structural });
  }
}

/** After a reconnect every row is new; only send the ones that really differ. */
function sameEntity(a: Entity, b: Entity): boolean {
  return (
    a.state === b.state &&
    a.last_changed === b.last_changed &&
    a.last_updated === b.last_updated &&
    JSON.stringify(a.attributes) === JSON.stringify(b.attributes)
  );
}
