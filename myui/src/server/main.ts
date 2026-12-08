/**
 * MyUI add-on server: serves the app, keeps one connection to Home Assistant
 * and relays live state to every screen over /api/live.
 */
import { join, normalize } from "node:path";
import type { ServerWebSocket } from "bun";
import { type ClientMessage, type ServerMessage, type User, isAllowedCall } from "../shared/protocol";
import { loadTabs, TABS_FILE, THEME_FILE, watchConfig } from "./config";
import { DemoSource } from "./demo";
import { HaSource, haOptionsFromEnv } from "./ha";
import { Hub } from "./hub";
import { plainIp } from "./net";
import type { Source } from "./source";
import { type Screen, Views } from "./views";

const PORT = Number(process.env.PORT ?? 8099);
const WEB_ROOT = join(import.meta.dir, "../../dist/web");
/** The Supervisor's ingress proxy. Under the add-on, only it may reach us. */
const INGRESS_PROXY = "172.30.32.2";
const UNDER_SUPERVISOR = Boolean(process.env.SUPERVISOR_TOKEN);
/** With `addon_config` mapped, the Supervisor mounts the add-on's own config folder at /config. */
const CONFIG_DIR = process.env.MYUI_CONFIG_DIR ?? (UNDER_SUPERVISOR ? "/config" : join(import.meta.dir, "../../config.local"));

function pickSource(): Source {
  if (process.env.MYUI_DEMO === "1") return new DemoSource();
  const opts = haOptionsFromEnv();
  if (!opts) {
    console.error("[myui] No Home Assistant connection: set HA_URL and HA_TOKEN, or MYUI_DEMO=1.");
    process.exit(1);
  }
  return new HaSource(opts);
}

const source = pickSource();
const hub = new Hub((event) => {
  switch (event.t) {
    case "patch":
      views.patch(event.upsert, event.remove, event.structural);
      return;
    case "registries":
      views.refresh();
      return;
    case "ha":
      for (const ws of sockets) send(ws, { t: "ha", connected: event.connected });
      return;
  }
});
const views = new Views(hub);
source.onEntities((msg, full) => hub.ingest(msg, full));
source.onRegistries((r) => hub.setRegistries(r));
source.onConnection((c) => hub.setConnected(c));

views.setConfig(await loadTabs(CONFIG_DIR));
watchConfig(CONFIG_DIR, async (file) => {
  if (file === TABS_FILE) views.setConfig(await loadTabs(CONFIG_DIR));
});

/** Who is using this screen, as told by Home Assistant's ingress. */
function userFrom(req: Request): User {
  const h = req.headers;
  return {
    id: h.get("x-remote-user-id"),
    name: h.get("x-remote-user-name"),
    displayName: h.get("x-remote-user-display-name"),
  };
}

async function serveStatic(pathname: string): Promise<Response> {
  const rel = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, "");
  const path = join(WEB_ROOT, rel === "/" ? "index.html" : rel);
  if (!path.startsWith(WEB_ROOT)) return new Response("Not found", { status: 404 });
  let file = Bun.file(path);
  if (!(await file.exists())) file = Bun.file(join(WEB_ROOT, "index.html")); // single-page app
  const immutable = path.includes("/assets/");
  return new Response(file, {
    headers: { "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache" },
  });
}

const refusedLogged = new Set<string>();
function fromIngress(address: string | undefined): boolean {
  const ip = plainIp(address);
  if (ip === INGRESS_PROXY) return true;
  const key = ip ?? "unknown";
  if (!refusedLogged.has(key)) {
    refusedLogged.add(key);
    console.warn(`[myui] refused a request from ${key}: only Home Assistant ingress (${INGRESS_PROXY}) may connect`);
  }
  return false;
}

interface SocketData {
  user: User;
  screen: Screen;
}
type Socket = ServerWebSocket<SocketData>;
const sockets = new Set<Socket>();
const send = (ws: Socket, msg: ServerMessage) => ws.send(JSON.stringify(msg));

/** Design tokens from the style guide, if the household has put them in the config folder. */
async function serveTheme(): Promise<Response> {
  const file = Bun.file(join(CONFIG_DIR, THEME_FILE));
  const headers = { "content-type": "text/css; charset=utf-8", "cache-control": "no-cache" };
  return (await file.exists()) ? new Response(file, { headers }) : new Response("", { headers });
}

const server = Bun.serve<SocketData>({
  port: PORT,
  hostname: "0.0.0.0",
  async fetch(req, srv) {
    if (UNDER_SUPERVISOR && !fromIngress(srv.requestIP(req)?.address)) {
      return new Response("Forbidden", { status: 403 });
    }
    const url = new URL(req.url);
    if (url.pathname === "/api/live") {
      const data = { user: userFrom(req) } as SocketData;
      return srv.upgrade(req, { data })
        ? undefined
        : new Response("Expected WebSocket", { status: 426 });
    }
    if (url.pathname === "/theme.css") return serveTheme();
    if (url.pathname === "/api/health") return Response.json({ ok: true, ha: hub.connected });
    return serveStatic(url.pathname);
  },
  websocket: {
    perMessageDeflate: true,
    open(ws: Socket) {
      hub.flush();
      ws.data.screen = { send: (msg) => send(ws, msg) };
      sockets.add(ws);
      views.add(ws.data.screen);
      send(ws, { t: "hello", user: ws.data.user, haLanguage: source.language(), tabs: views.summaries() });
      send(ws, { t: "ha", connected: hub.connected });
      // No entities yet: the screen says which tab it shows, and gets only that.
    },
    close(ws: Socket) {
      sockets.delete(ws);
      views.remove(ws.data.screen);
    },
    async message(ws: Socket, raw) {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (msg?.t === "open" && typeof msg.tab === "string") {
        views.open(ws.data.screen, msg.tab);
        return;
      }
      if (msg?.t !== "call" || typeof msg.id !== "number") return;
      const reply = (ok: boolean, error?: string) => {
        ws.send(JSON.stringify({ t: "result", id: msg.id, ok, ...(error ? { error } : {}) } satisfies ServerMessage));
      };
      if (!isAllowedCall(msg) || !views.allows(ws.data.screen, msg.entity_id)) {
        reply(false, "not allowed");
        return;
      }
      try {
        await source.callService(msg.domain, msg.service, msg.entity_id, msg.data);
        reply(true);
      } catch (e) {
        reply(false, e instanceof Error ? e.message : String(e));
      }
    },
  },
});

source.start();
console.log(`[myui] listening on :${server.port}${process.env.MYUI_DEMO === "1" ? " (demo home)" : ""}`);
