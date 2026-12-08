# MyUI

A fast, sleek dashboard for Home Assistant.

## Use it

After installing and starting the add-on, open **MyUI** in the Home Assistant sidebar. It works in the
Home Assistant Companion app and over Nabu Casa remote access, because it is served through Home
Assistant (ingress). Each person signs in to Home Assistant as usual; MyUI greets them by name.

## Tabs

MyUI is organised in tabs, each focused on one aspect of the home: a room, safety, comfort, the
night… Inside a tab, controls and readings flow together on one surface, without card borders
(a frame is drawn only where the tab asks for one).

A screen only receives the entities of the tab it is showing, trimmed to what it displays. Switching
tab swaps what is sent. A screen can also only control entities its current tab shows.

Without a tabs file, MyUI makes one tab per Home Assistant area, plus Safety (alarms, locks, doors
and windows, presence) and Comfort (climate, fans, temperature and humidity).

To choose your own tabs, put a `tabs.yaml` in the add-on's config folder
(`/addon_configs/<id>_myui/`, reachable with the File editor or Samba add-ons). A tab picks entities
by name, or by rules on area, label, domain and device class. See `examples/tabs.yaml` in the
repository for every option. Saving the file updates open screens within a second.

Hidden, disabled, configuration and diagnostic entities are never picked by a rule (list them by
name to show them anyway).

## Style

The look comes from design tokens (CSS variables). To apply a style without rebuilding, put a
`theme.css` that sets the same variables in the add-on's config folder; it loads after the built-in
tokens.

The interface is in Italian and English. It follows the language of the phone or tablet; the
button at the top right switches it on that device.

## Notes

- MyUI only calls a short list of services (turn on/off, toggle, set temperature and HVAC mode,
  run scenes and scripts). Everything else is refused by the add-on.
- Only Home Assistant's ingress proxy can reach the add-on. A direct full-screen entry for wall
  tablets is planned.
