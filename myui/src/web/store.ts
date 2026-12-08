/**
 * The page's view of the home: one fine-grained Solid store. Patches from the
 * worker are applied in one batch per animation frame, and `reconcile` keeps
 * unchanged values identical, so only what changed re-renders.
 */
import { batch, createSignal } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import { domainOf, type Entity } from "../shared/entities";
import type { ClientMessage, User } from "../shared/protocol";
import type { TabSummary, TabView } from "../shared/tabs";
import type { FromWorker, ToWorker } from "./live.worker";
import LiveWorker from "./live.worker?worker";

interface HomeState {
  /** The first view has arrived. */
  ready: boolean;
  tabs: TabSummary[];
  /** The tab this screen shows. */
  tab: string | null;
  /** Its layout; null until the server (or the cache) has it. */
  view: TabView | null;
  /** Entities of the shown tab only. */
  entities: Record<string, Entity>;
  user: User | null;
  haLanguage: string | null;
}

const [home, setHome] = createStore<HomeState>({
  ready: false,
  tabs: [],
  tab: null,
  view: null,
  entities: {},
  user: null,
  haLanguage: null,
});
export { home };

const [socketOpen, setSocketOpen] = createSignal(false);
const [haConnected, setHaConnected] = createSignal(false);
export const online = () => socketOpen() && haConnected();

/**
 * Last confirmed state of every tab seen on this screen. A tab seen before
 * paints at once from here while the server sends the fresh picture; it is
 * also the truth optimistic changes roll back to.
 */
const cache = new Map<string, { view: TabView; truth: Map<string, Entity> }>();
const truthOf = (id: string) => (home.tab ? cache.get(home.tab)?.truth.get(id) : undefined);
/** Entities showing an optimistic change, with the timer that undoes it. */
const optimistic = new Map<string, ReturnType<typeof setTimeout>>();

const TAB_KEY = "myui.tab";
const savedTab = () => (typeof localStorage !== "undefined" ? localStorage.getItem(TAB_KEY) : null);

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

function showCached(tab: string) {
  const c = cache.get(tab);
  if (!c) {
    setHome({ view: null });
    setHome("entities", reconcile({}));
    return;
  }
  setHome("view", reconcile(c.view));
  setHome("entities", reconcile(Object.fromEntries(c.truth)));
}

/** Shows a tab: from the cache at once if seen before, then live from the server. */
export function selectTab(tab: string) {
  if (tab === home.tab) return;
  for (const id of [...optimistic.keys()]) clearOptimistic(id);
  setHome({ tab });
  localStorage.setItem(TAB_KEY, tab);
  showCached(tab);
  open(tab);
}

/** Last tab asked of the worker, which repeats it to the server after a reconnect. */
let opened: string | null = null;
function open(tab: string) {
  if (tab === opened) return;
  opened = tab;
  post({ t: "open", tab });
}

function apply(m: FromWorker) {
  switch (m.t) {
    case "socket":
      setSocketOpen(m.open);
      return;
    case "ha":
      setHaConnected(m.connected);
      return;
    case "hello":
      setHome({ user: m.user, haLanguage: m.haLanguage });
      applyTabs(m.tabs);
      return;
    case "tabs":
      applyTabs(m.tabs);
      return;
    case "view": {
      const truth = new Map(m.entities.map((e) => [e.entity_id, e]));
      cache.set(m.view.id, { view: m.view, truth });
      if (home.tab !== m.view.id) {
        // A late answer for a tab the person already left: keep it cached only.
        if (home.tabs.some((t) => t.id === home.tab)) return;
        // Otherwise the server moved this screen because its tab was removed.
        opened = m.view.id;
        setHome({ tab: m.view.id });
        localStorage.setItem(TAB_KEY, m.view.id);
      }
      for (const id of [...optimistic.keys()]) clearOptimistic(id);
      setHome("view", reconcile(m.view));
      setHome("entities", reconcile(Object.fromEntries(truth)));
      setHome({ ready: true });
      return;
    }
    case "patch": {
      const truth = cache.get(m.tab)?.truth;
      for (const e of m.upsert) truth?.set(e.entity_id, e);
      for (const id of m.remove) truth?.delete(id);
      if (m.tab !== home.tab) return; // late patch for a tab just left
      for (const e of m.upsert) {
        clearOptimistic(e.entity_id);
        setHome("entities", e.entity_id, reconcile(e));
      }
      for (const id of m.remove) setHome("entities", id, undefined!);
      return;
    }
    case "result":
      pendingCalls.get(m.id)?.(m.ok, m.error);
      pendingCalls.delete(m.id);
      return;
  }
}

function applyTabs(tabs: TabSummary[]) {
  setHome("tabs", reconcile(tabs));
  for (const id of cache.keys()) if (!tabs.some((t) => t.id === id)) cache.delete(id);
  // Keep this screen's tab when it still exists; else the saved one, else the first.
  const want = [home.tab, savedTab()].find((id) => id && tabs.some((t) => t.id === id)) ?? tabs[0]?.id ?? null;
  if (want === null) {
    // No tabs at all (no areas, no file): show the empty state.
    setHome({ tab: null, view: null, ready: true });
    return;
  }
  if (want !== home.tab) {
    setHome({ tab: want });
    showCached(want);
  }
  open(want);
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
  const real = truthOf(id);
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
