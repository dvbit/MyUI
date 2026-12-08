# MyUI

A fast, sleek, open source UI for Home Assistant, shipped as a Home Assistant add-on.

## Install (Home Assistant OS or Supervised)

1. Settings → Add-ons → Add-on store → ⋮ → Repositories, and add `https://github.com/dvbit/MyUI`.
2. Install **MyUI**, start it, and open it from the sidebar.

Home Assistant builds the add-on on your machine the first time, which takes a few minutes on a
Raspberry Pi.

## How it is built

- **Add-on server** (`myui/src/server`, Bun): one connection to Home Assistant through the Supervisor
  (`SUPERVISOR_TOKEN`), `subscribe_entities` with compressed diffs, registries refreshed on change.
  Updates arriving within 16 ms are folded into one patch and fanned out to every open screen over
  `/api/live`. The screen's user comes from Home Assistant's ingress headers.
- **App** (`myui/src/web`, SolidJS + Vite + Tailwind v4): a Web Worker owns the live connection and
  merges patches; the page applies them once per animation frame into one fine-grained store, so a new
  reading only rewrites its own text. Taps change the tile at once and roll back if Home Assistant
  refuses.
- **Shared** (`myui/src/shared`): the entity reducer and the server–screen protocol.

## Develop

```sh
cd myui
bun install
bun run dev            # demo home, no Home Assistant needed: http://localhost:5173
HA_URL=http://homeassistant.local:8123 HA_TOKEN=<long-lived token> MYUI_DEMO=0 bun run dev
bun test && bun run typecheck && bun run build
```

`bun run demo` builds the app and serves it with the demo home at http://localhost:8099.

## License

MIT
