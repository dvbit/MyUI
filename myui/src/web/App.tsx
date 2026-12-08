import { createMemo, createSignal, For, Match, Show, Switch } from "solid-js";
import { domainOf } from "../shared/entities";
import { lang, setLang, t } from "./i18n";
import { home, lastError, online } from "./store";
import { ClimateTile, SceneTile, SensorTile, ToggleTile } from "./tiles";

const TOGGLES = new Set(["light", "switch", "fan", "input_boolean"]);
const SENSORS = new Set(["sensor", "binary_sensor"]);
const SCENES = new Set(["scene", "script"]);
const OTHER = "__other";

type Kind = "toggle" | "climate" | "sensor";
const kindOf = (id: string): Kind | null => {
  const d = domainOf(id);
  if (TOGGLES.has(d)) return "toggle";
  if (d === "climate") return "climate";
  if (SENSORS.has(d)) return "sensor";
  return null;
};
const ORDER: Record<Kind, number> = { climate: 0, toggle: 1, sensor: 2 };

const nameKey = (id: string) =>
  ((home.entities[id]?.attributes.friendly_name as string | undefined) ?? id).toLocaleLowerCase();

/** Which tiles go in which room. Tracks entity ids and registries, not live values. */
const rooms = createMemo(() => {
  const byArea = new Map<string, string[]>();
  for (const id of Object.keys(home.entities)) {
    if (home.excluded[id]) continue;
    const kind = kindOf(id);
    if (!kind) continue;
    const area = home.entityAreas[id] ?? OTHER;
    // Unassigned sensors would flood the screen: only sensors placed in a room are shown.
    if (kind === "sensor" && area === OTHER) continue;
    let list = byArea.get(area);
    if (!list) byArea.set(area, (list = []));
    list.push(id);
  }
  for (const list of byArea.values()) {
    list.sort((a, b) => ORDER[kindOf(a)!] - ORDER[kindOf(b)!] || nameKey(a).localeCompare(nameKey(b), lang()));
  }
  const named = home.areas
    .filter((a) => byArea.has(a.area_id))
    .map((a) => ({ id: a.area_id, name: a.name, ids: byArea.get(a.area_id)! }));
  const other = byArea.get(OTHER);
  return other ? [...named, { id: OTHER, name: "", ids: other }] : named;
});

const scenes = createMemo(() =>
  Object.keys(home.entities)
    .filter((id) => SCENES.has(domainOf(id)) && !home.excluded[id])
    .sort((a, b) => nameKey(a).localeCompare(nameKey(b), lang())),
);

function Tile(props: { id: string }) {
  return (
    <Switch>
      <Match when={kindOf(props.id) === "climate"}><ClimateTile id={props.id} /></Match>
      <Match when={kindOf(props.id) === "sensor"}><SensorTile id={props.id} /></Match>
      <Match when={kindOf(props.id) === "toggle"}><ToggleTile id={props.id} /></Match>
    </Switch>
  );
}

export function App() {
  const [room, setRoom] = createSignal<string | null>(null);
  const shown = () => (room() ? rooms().filter((r) => r.id === room()) : rooms());
  const roomName = (r: { id: string; name: string }) => (r.id === OTHER ? t("other") : r.name);
  const greeting = () => {
    const name = home.user?.displayName ?? home.user?.name;
    return name ? t("hello", { name: name.split(" ")[0]! }) : t("home");
  };

  return (
    <div class="app">
      <header class="topbar">
        <h1 class="title">{greeting()}</h1>
        <button type="button" class="lang" onClick={() => setLang(lang() === "it" ? "en" : "it")}>
          {t("language")}
        </button>
      </header>

      <Show when={home.ready && !online()}>
        <p class="banner" role="status">{t("offline")}</p>
      </Show>
      <Show when={lastError()}>
        <p class="banner banner-error" role="alert">{t("failed", { error: lastError()! })}</p>
      </Show>

      <Show when={home.ready} fallback={<p class="muted pad">{t("loading")}</p>}>
        <Show when={scenes().length}>
          <section aria-label={t("scenes")} class="scenes">
            <For each={scenes()}>{(id) => <SceneTile id={id} />}</For>
          </section>
        </Show>

        <nav class="rooms" aria-label="Rooms">
          <button type="button" class="room" aria-current={room() === null ? "page" : undefined} onClick={() => setRoom(null)}>
            {t("all")}
          </button>
          <For each={rooms()}>
            {(r) => (
              <button type="button" class="room" aria-current={room() === r.id ? "page" : undefined} onClick={() => setRoom(r.id)}>
                {roomName(r)}
              </button>
            )}
          </For>
        </nav>

        <main class="pad">
          <Show when={shown().length} fallback={<p class="muted">{t("empty")}</p>}>
            <For each={shown()}>
              {(r) => (
                <section class="room-section">
                  <Show when={!room()}><h2 class="section-title">{roomName(r)}</h2></Show>
                  <div class="grid">
                    <For each={r.ids}>{(id) => <Tile id={id} />}</For>
                  </div>
                </section>
              )}
            </For>
          </Show>
        </main>
      </Show>
    </div>
  );
}
