/**
 * Entity model and the reducer for Home Assistant's `subscribe_entities`
 * compressed messages. Shared by the server (which keeps the live state) and
 * by tests. Pure functions, no I/O.
 */

export type Attributes = Record<string, unknown>;

export interface Entity {
  entity_id: string;
  state: string;
  attributes: Attributes;
  last_changed: number; // epoch seconds
  last_updated: number; // epoch seconds
}

/** `a` entry of a subscribe_entities message. */
export interface CompressedState {
  s: string;
  a?: Attributes;
  c?: string | { id: string };
  lc?: number;
  lu?: number;
}

/** `c` entry of a subscribe_entities message. */
export interface CompressedDiff {
  "+"?: Partial<CompressedState>;
  "-"?: { a?: string[] };
}

export interface EntitiesMessage {
  a?: Record<string, CompressedState>;
  c?: Record<string, CompressedDiff>;
  r?: string[];
}

/** Rows touched by one or more messages: an Entity to upsert, or null to remove. */
export type Changes = Map<string, Entity | null>;

export function decodeAdd(entityId: string, raw: CompressedState): Entity {
  const lc = raw.lc ?? 0;
  return {
    entity_id: entityId,
    state: raw.s,
    attributes: raw.a ?? {},
    last_changed: lc,
    last_updated: raw.lu ?? lc,
  };
}

/**
 * Applies one diff to a row. Returns the same object when nothing a viewer
 * could see changed, so reactive consumers don't re-render.
 */
export function applyDiff(prev: Entity, diff: CompressedDiff): Entity {
  const add = diff["+"];
  const removed = diff["-"]?.a;
  let attributes = prev.attributes;
  if (add?.a || removed?.length) {
    attributes = { ...prev.attributes, ...add?.a };
    for (const key of removed ?? []) delete attributes[key];
    if (shallowEqual(attributes, prev.attributes)) attributes = prev.attributes;
  }
  const state = add?.s ?? prev.state;
  const last_changed = add?.lc ?? prev.last_changed;
  const last_updated = add?.lu ?? (add?.lc ?? prev.last_updated);
  if (
    state === prev.state &&
    attributes === prev.attributes &&
    last_changed === prev.last_changed
  ) {
    return prev;
  }
  return { entity_id: prev.entity_id, state, attributes, last_changed, last_updated };
}

/**
 * Folds a message into `changes`, reading current rows from `lookup`.
 * Several messages can be folded into the same `changes` before applying,
 * which is how bursts collapse into one update per entity.
 */
export function foldMessage(
  msg: EntitiesMessage,
  lookup: (id: string) => Entity | undefined,
  changes: Changes,
): Changes {
  const current = (id: string) => (changes.has(id) ? changes.get(id) ?? undefined : lookup(id));
  for (const [id, raw] of Object.entries(msg.a ?? {})) changes.set(id, decodeAdd(id, raw));
  for (const [id, diff] of Object.entries(msg.c ?? {})) {
    const prev = current(id);
    if (!prev) continue;
    const next = applyDiff(prev, diff);
    if (next !== prev) changes.set(id, next);
  }
  for (const id of msg.r ?? []) changes.set(id, null);
  return changes;
}

function shallowEqual(a: Attributes, b: Attributes): boolean {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) {
    if (!(k in b)) return false;
    const va = a[k];
    const vb = b[k];
    if (va === vb) continue;
    if (typeof va === "object" && va !== null && JSON.stringify(va) === JSON.stringify(vb)) continue;
    return false;
  }
  return true;
}

export const domainOf = (entityId: string) => entityId.slice(0, entityId.indexOf("."));
