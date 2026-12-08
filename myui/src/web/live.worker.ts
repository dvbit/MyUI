/**
 * Owns the live connection to the MyUI server, off the main thread.
 * Patches that arrive close together are merged per entity and handed to the
 * page at most once per frame.
 */
import type { Entity } from "../shared/entities";
import type { ClientMessage, ServerMessage } from "../shared/protocol";

export type ToWorker = { t: "init"; url: string } | ClientMessage;
export type FromWorker = ServerMessage | { t: "socket"; open: boolean };

const scope = self as unknown as DedicatedWorkerGlobalScope;
let url = "";
let ws: WebSocket | null = null;
let retry = 0;
const outbox: ClientMessage[] = [];

/** The tab this screen shows; told to the server again after every reconnect. */
let shown: string | null = null;

let pendingTab = "";
let upsert = new Map<string, Entity>();
let remove = new Set<string>();
let scheduled = false;

function flush() {
  scheduled = false;
  if (!upsert.size && !remove.size) return;
  scope.postMessage({ t: "patch", tab: pendingTab, upsert: [...upsert.values()], remove: [...remove] } satisfies FromWorker);
  upsert = new Map();
  remove = new Set();
}

function queuePatch(msg: Extract<ServerMessage, { t: "patch" }>) {
  if (msg.tab !== pendingTab) {
    flush();
    pendingTab = msg.tab;
  }
  for (const e of msg.upsert) {
    upsert.set(e.entity_id, e);
    remove.delete(e.entity_id);
  }
  for (const id of msg.remove) {
    upsert.delete(id);
    remove.add(id);
  }
  if (!scheduled) {
    scheduled = true;
    setTimeout(flush, 16);
  }
}

function connect() {
  const socket = new WebSocket(url);
  ws = socket;
  socket.onopen = () => {
    retry = 0;
    scope.postMessage({ t: "socket", open: true } satisfies FromWorker);
    if (shown) socket.send(JSON.stringify({ t: "open", tab: shown } satisfies ClientMessage));
    for (const m of outbox.splice(0)) socket.send(JSON.stringify(m));
  };
  socket.onmessage = (ev) => {
    const msg = JSON.parse(String(ev.data)) as ServerMessage;
    if (msg.t === "patch") return queuePatch(msg);
    if (msg.t === "view") {
      // A fresh snapshot replaces anything still queued.
      upsert = new Map();
      remove = new Set();
    }
    scope.postMessage(msg);
  };
  socket.onclose = () => {
    ws = null;
    scope.postMessage({ t: "socket", open: false } satisfies FromWorker);
    setTimeout(connect, Math.min(10_000, 250 * 2 ** retry++));
  };
}

scope.onmessage = (ev: MessageEvent<ToWorker>) => {
  const msg = ev.data;
  if (msg.t === "init") {
    url = msg.url;
    connect();
    return;
  }
  if (msg.t === "open") {
    shown = msg.tab;
    // Not queued: on reconnect the latest tab is sent anyway.
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    return;
  }
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  else outbox.push(msg);
};
