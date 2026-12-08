# MyUI

A fast, sleek dashboard for Home Assistant.

## Use it

After installing and starting the add-on, open **MyUI** in the Home Assistant sidebar. It works in the
Home Assistant Companion app and over Nabu Casa remote access, because it is served through Home
Assistant (ingress). Each person signs in to Home Assistant as usual; MyUI greets them by name.

## What it shows

- Rooms come from your Home Assistant areas. A device's area applies to its entities.
- Lights, switches, fans and input booleans: tap to turn on or off.
- Thermostats: current temperature, and the target with − and +.
- Sensors and binary sensors placed in a room.
- Scenes and scripts as buttons at the top.
- Hidden, disabled, configuration and diagnostic entities are left out.

The interface is in Italian and English. It follows the language of the phone or tablet; the
button at the top right switches it on that device.

## Notes

- MyUI only calls a short list of services (turn on/off, toggle, set temperature and HVAC mode,
  run scenes and scripts). Everything else is refused by the add-on.
- Only Home Assistant's ingress proxy can reach the add-on. A direct full-screen entry for wall
  tablets is planned.
