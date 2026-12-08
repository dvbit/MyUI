/**
 * The page's view of the home: one fine-grained Solid store. Patches from the
 * worker are applied in one batch per animation frame, and `reconcile` keeps
 * unchanged values identical, so only what changed re-renders.
 */
import { batch, createSignal } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import { domainOf, type Entity } from "../shared/entities";
import type { Area, ClientMessage, User } from "../shared/protocol";
import type { FromWorker, ToWorker } from "./live.worker";
import LiveWorker from "./live.worker?worker";

interface HomeState {
  ready: boolean;
  entities: Record<string, Entity>;
  areas: Area[];
  entityAreas: Record<string, string>;
  excluded: Record<string, true>;
  user: User | null;
  haLanguage: string | null;
}

const [home, setHome] = createStore<HomeState>({
  ready: false,
  entities: {},
  areas: [],
  entityAreas: {},
  excluded: {},
  user: null,
  haLanguage: null,
});
export { home };

const [socketOpen, setSocketOpen] = createSignal(false);
const [haConnected, setHaConnected] = createSignal(false);
export const online = () => socketOpen() && haConnected();

/** Last state the server confirmed, for rolling back optimistic changes. */
const truth = new Map<string, Entity>();
/** Entities showing an optimistic change, with the timer that undoes it. */
const optimistic = new Map<string, ReturnType<typeof setTimeout>>();

const worker = new LiveWorker();
const post = (m: ToWorker) => worker.postMessage(m);

let queued: FromWorker[] = [];
let frame = 0;
worker.onmessage = (ev: MessageEvent<FromWorker>) => {
  queued.push(ev.data);
  frame ||= requestAnimationFrame(applyQueued);
};

function applyQueued() {
  frame = 0;
  const msgs = queued;
  queued = [];
  batch(() => {
    for (const m of msgs) apply(m);
  });
}

function apply(m: FromWorker) {
  switch (m.t) {
    case "socket":
      setSocketOpen(m.open);
      return;
    case "ha":
      setHaConnected(m.connected);
      return;
    case "hello": {
      truth.clear();
      const entities: Record<string, Entity> = {};
      for (const e of m.entities) {
        truth.set(e.entity_id, e);
        entities[e.entity_id] = e;
      }
      setHome("entities", reconcile(entities));
      setHome({
        ready: true,
        user: m.user,
        haLanguage: m.haLanguage,
        areas: m.areas,
        entityAreas: m.entityAreas,
        excluded: Object.fromEntries(m.excluded.map((id) => [id, true as const])),
      });
      return;
    }
    case "patch":
      for (const e of m.upsert) {
        truth.set(e.entity_id, e);
        clearOptimistic(e.entity_id);
        setHome("entities", e.entity_id, reconcile(e));
      }
      for (const id of m.remove) {
        truth.delete(id);
        setHome("entities", id, undefined!);
      }
      return;
    case "areas":
      setHome({
        areas: m.areas,
        entityAreas: m.entityAreas,
        excluded: Object.fromEntries(m.excluded.map((id) => [id, true as const])),
      });
      return;
    case "result":
      pendingCalls.get(m.id)?.(m.ok, m.error);
      pendingCalls.delete(m.id);
      return;
  }
}

export function startLive() {
  const url = new URL("api/live", document.baseURI);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  post({ t: "init", url: url.href });
}

function clearOptimistic(id: string) {
  const t = optimistic.get(id);
  if (t) clearTimeout(t);
  optimistic.delete(id);
}

function rollback(id: string) {
  clearOptimistic(id);
  const real = truth.get(id);
  if (real) setHome("entities", id, reconcile(real));
}

let nextCall = 1;
const pendingCalls = new Map<number, (ok: boolean, error?: string) => void>();
const [lastError, setLastError] = createSignal<string | null>(null);
export { lastError };

/**
 * Calls a service. `guess` is applied to the tile at once; if Home Assistant
 * refuses, or nothing changes within 5 s, the tile goes back to the truth.
 */
export function call(
  entityId: string,
  service: string,
  data?: Record<string, unknown>,
  guess?: Partial<Pick<Entity, "state">> & { attributes?: Record<string, unknown> },
) {
  const id = nextCall++;
  const msg: ClientMessage = { t: "call", id, domain: domainOf(entityId), service, entity_id: entityId, data };
  if (guess && home.entities[entityId]) {
    clearOptimistic(entityId);
    if (guess.state !== undefined) setHome("entities", entityId, "state", guess.state);
    if (guess.attributes) setHome("entities", entityId, "attributes", (a) => ({ ...a, ...guess.attributes }));
    optimistic.set(entityId, setTimeout(() => rollback(entityId), 5000));
  }
  pendingCalls.set(id, (ok, error) => {
    if (ok) return;
    rollback(entityId);
    setLastError(error ?? "error");
    setTimeout(() => setLastError(null), 4000);
  });
  post(msg);
}
