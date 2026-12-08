# Changelog

## 0.4.0

- Thermostat as a dial: drag the knob around a cool-to-warm ring (or tap the ring, or use the
  arrow keys) to set the target; it shows at once and is sent when you let go. Current
  temperature and an on/off switch below. Italian and English, light and dark.

## 0.3.0

- Soft neumorphic style, light and dark: one background colour, controls raised out of it and
  pressed in when on; readings sit flat. The tab bar is a recessed track with the current tab
  raised. Text and state colours meet WCAG AA contrast, and focus shows a clear ring.

## 0.2.0

- Tabs replace room cards: each tab is focused on one aspect (a room, safety, comfort…), and
  controls flow together without card borders unless a tab asks for a frame.
- Each screen receives only the entities of the tab it shows, with only the attributes it uses.
  Switching tab swaps the subscription; a tab seen before paints at once from memory.
- A screen may only control entities shown on its current tab.
- Optional `tabs.yaml` in the add-on config folder: pick entities by name, area, label, domain or
  device class. Default tabs: one per area, Safety and Comfort.
- Optional `theme.css` in the same folder overrides the design tokens without rebuilding.
- Locks, covers and alarm panels are shown (read-only for now).

## 0.1.1

- Fix: opening MyUI showed "Forbidden" when the ingress proxy reached the add-on over a
  dual-stack socket. Refused requests are now logged with their address.

## 0.1.0

- First version: ingress panel, live state from Home Assistant, rooms from areas, tiles for
  lights, switches, fans, thermostats, sensors, scenes and scripts. Italian and English.
