/**
 * MyUI add-on server: serves the app, keeps one connection to Home Assistant
 * and relays live state to every screen over /api/live.
 */
import { join, normalize } from "node:path";
import type { ServerWebSocket } from "bun";
import { type ClientMessage, type ServerMessage, type User, isAllowedCall } from "../shared/protocol";
import { DemoSource } from "./demo";
import { HaSource, haOptionsFromEnv } from "./ha";
import { Hub } from "./hub";
import { plainIp } from "./net";
import type { Source } from "./source";

const PORT = Number(process.env.PORT ?? 8099);
const WEB_ROOT = join(import.meta.dir, "../../dist/web");
/** The Supervisor's ingress proxy. Under the add-on, only it may reach us. */
const INGRESS_PROXY = "172.30.32.2";
const UNDER_SUPERVISOR = Boolean(process.env.SUPERVISOR_TOKEN);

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
const TOPIC = "live";
let publish: (msg: ServerMessage) => void = () => {};
const hub = new Hub((msg) => publish(msg));
source.onEntities((msg, full) => hub.ingest(msg, full));
source.onRegistries((r) => hub.setRegistries(r));
source.onConnection((c) => hub.setConnected(c));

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

type Socket = ServerWebSocket<{ user: User }>;

const server = Bun.serve<{ user: User }>({
  port: PORT,
  hostname: "0.0.0.0",
  async fetch(req, srv) {
    if (UNDER_SUPERVISOR && !fromIngress(srv.requestIP(req)?.address)) {
      return new Response("Forbidden", { status: 403 });
    }
    const url = new URL(req.url);
    if (url.pathname === "/api/live") {
      return srv.upgrade(req, { data: { user: userFrom(req) } })
        ? undefined
        : new Response("Expected WebSocket", { status: 426 });
    }
    if (url.pathname === "/api/health") return Response.json({ ok: true, ha: hub.connected });
    return serveStatic(url.pathname);
  },
  websocket: {
    perMessageDeflate: true,
    open(ws: Socket) {
      hub.flush();
      const hello: ServerMessage = {
        t: "hello",
        user: ws.data.user,
        haLanguage: source.language(),
        entities: [...hub.entities.values()],
        areas: hub.areas,
        entityAreas: hub.entityAreas,
        excluded: hub.excluded,
      };
      ws.send(JSON.stringify(hello));
      ws.send(JSON.stringify({ t: "ha", connected: hub.connected } satisfies ServerMessage));
      ws.subscribe(TOPIC);
    },
    async message(ws: Socket, raw) {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (msg?.t !== "call" || typeof msg.id !== "number") return;
      const reply = (ok: boolean, error?: string) => {
        ws.send(JSON.stringify({ t: "result", id: msg.id, ok, ...(error ? { error } : {}) } satisfies ServerMessage));
      };
      if (!isAllowedCall(msg)) {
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

publish = (msg) => server.publish(TOPIC, JSON.stringify(msg));
source.start();
console.log(`[myui] listening on :${server.port}${process.env.MYUI_DEMO === "1" ? " (demo home)" : ""}`);
