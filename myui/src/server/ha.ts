/**
 * Minimal Home Assistant WebSocket client for the add-on: authenticates,
 * subscribes to entities (compressed diffs) and registry changes, calls
 * services, and reconnects with backoff.
 */
import type { EntitiesMessage } from "../shared/entities";
import type { Area, Label } from "../shared/tabs";
import type { Registries, Source } from "./source";

interface RegistryEntry {
  entity_id: string;
  area_id: string | null;
  device_id: string | null;
  hidden_by: string | null;
  disabled_by: string | null;
  entity_category: string | null;
  labels?: string[];
}

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void };

export interface HaOptions {
  url: string; // ws(s)://…/websocket
  token: string;
}

export function haOptionsFromEnv(env = process.env): HaOptions | null {
  if (env.SUPERVISOR_TOKEN) {
    return { url: "ws://supervisor/core/websocket", token: env.SUPERVISOR_TOKEN };
  }
  if (env.HA_URL && env.HA_TOKEN) {
    const base = env.HA_URL.replace(/\/+$/, "").replace(/^http/, "ws");
    return { url: `${base}/api/websocket`, token: env.HA_TOKEN };
  }
  return null;
}

export class HaSource implements Source {
  private ws: WebSocket | null = null;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private handlers = new Map<number, (event: unknown) => void>();
  private retry = 0;
  private lang: string | null = null;
  private entitiesCb: (msg: EntitiesMessage, full: boolean) => void = () => {};
  private registriesCb: (r: Registries) => void = () => {};
  private connectionCb: (c: boolean) => void = () => {};
  private registryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private opts: HaOptions) {}

  onEntities(cb: (msg: EntitiesMessage, full: boolean) => void) { this.entitiesCb = cb; }
  onRegistries(cb: (r: Registries) => void) { this.registriesCb = cb; }
  onConnection(cb: (c: boolean) => void) { this.connectionCb = cb; }
  language() { return this.lang; }

  start() { this.connect(); }

  async callService(domain: string, service: string, entityId: string, data?: Record<string, unknown>) {
    await this.send({ type: "call_service", domain, service, service_data: data ?? {}, target: { entity_id: entityId } });
  }

  private connect() {
    const ws = new WebSocket(this.opts.url);
    this.ws = ws;
    ws.onmessage = (ev) => this.onMessage(JSON.parse(String(ev.data)));
    ws.onclose = () => this.onClose();
    ws.onerror = () => ws.close();
  }

  private onClose() {
    this.ws = null;
    for (const p of this.pending.values()) p.reject(new Error("connection lost"));
    this.pending.clear();
    this.handlers.clear();
    this.connectionCb(false);
    const delay = Math.min(30_000, 500 * 2 ** this.retry++);
    setTimeout(() => this.connect(), delay);
  }

  private onMessage(msg: any) {
    switch (msg.type) {
      case "auth_required":
        this.ws?.send(JSON.stringify({ type: "auth", access_token: this.opts.token }));
        return;
      case "auth_invalid":
        console.error("[myui] Home Assistant refused the token:", msg.message);
        this.ws?.close();
        return;
      case "auth_ok":
        this.retry = 0;
        void this.onReady();
        return;
      case "result": {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        msg.success ? p.resolve(msg.result) : p.reject(new Error(msg.error?.message ?? "failed"));
        return;
      }
      case "event":
        this.handlers.get(msg.id)?.(msg.event);
        return;
    }
  }

  private async onReady() {
    try {
      const config = (await this.send({ type: "get_config" })) as { language?: string };
      this.lang = config.language ?? null;
      let first = true;
      await this.subscribe({ type: "subscribe_entities" }, (event) => {
        this.entitiesCb(event as EntitiesMessage, first);
        first = false;
      });
      for (const type of ["area_registry_updated", "entity_registry_updated", "device_registry_updated", "label_registry_updated"]) {
        await this.subscribe({ type: "subscribe_events", event_type: type }, () => this.scheduleRegistries());
      }
      await this.loadRegistries();
      this.connectionCb(true);
    } catch (e) {
      console.error("[myui] setup failed:", e);
      this.ws?.close();
    }
  }

  /** Bursts of registry events (e.g. renaming many entities) cause one refetch. */
  private scheduleRegistries() {
    if (this.registryTimer) return;
    this.registryTimer = setTimeout(() => {
      this.registryTimer = null;
      void this.loadRegistries().catch((e) => console.error("[myui] registry refresh failed:", e));
    }, 500);
  }

  private async loadRegistries() {
    const [areas, entities, devices, labels] = (await Promise.all([
      this.send({ type: "config/area_registry/list" }),
      this.send({ type: "config/entity_registry/list" }),
      this.send({ type: "config/device_registry/list" }),
      // Labels arrived in HA 2024.4; older cores simply have none.
      this.send({ type: "config/label_registry/list" }).catch(() => []),
    ])) as [Area[], RegistryEntry[], { id: string; area_id: string | null; labels?: string[] }[], Label[]];
    const deviceById = new Map(devices.map((d) => [d.id, d]));
    const entityAreas: Record<string, string> = {};
    const entityLabels: Record<string, string[]> = {};
    const excluded: string[] = [];
    for (const e of entities) {
      if (e.hidden_by || e.disabled_by || e.entity_category) excluded.push(e.entity_id);
      const device = e.device_id ? deviceById.get(e.device_id) : undefined;
      const area = e.area_id ?? device?.area_id;
      if (area) entityAreas[e.entity_id] = area;
      const own = [...(e.labels ?? []), ...(device?.labels ?? [])];
      if (own.length) entityLabels[e.entity_id] = [...new Set(own)];
    }
    this.registriesCb({
      areas: areas.map((a) => ({ area_id: a.area_id, name: a.name })),
      labels: labels.map((l) => ({ label_id: l.label_id, name: l.name })),
      entityAreas,
      entityLabels,
      excluded,
    });
  }

  private send(cmd: Record<string, unknown>): Promise<unknown> {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error("not connected"));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ ...cmd, id }));
    });
  }

  private async subscribe(cmd: Record<string, unknown>, handler: (event: unknown) => void) {
    const id = this.nextId;
    this.handlers.set(id, handler);
    await this.send(cmd);
  }
}
