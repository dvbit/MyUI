import {
  mdiCheck, mdiCoffeeMaker, mdiDoorClosed, mdiDoorOpen, mdiFan, mdiFlash, mdiGauge, mdiHomeThermometerOutline,
  mdiLightbulbOutline, mdiLightbulbOn, mdiMinus, mdiPalette, mdiPlay, mdiPlus, mdiPowerPlug, mdiThermometer,
  mdiToggleSwitchOutline, mdiWaterPercent,
} from "@mdi/js";

export const icons = {
  check: mdiCheck, coffee: mdiCoffeeMaker, doorClosed: mdiDoorClosed, doorOpen: mdiDoorOpen, fan: mdiFan,
  flash: mdiFlash, gauge: mdiGauge, climate: mdiHomeThermometerOutline, lightOff: mdiLightbulbOutline,
  lightOn: mdiLightbulbOn, minus: mdiMinus, scene: mdiPalette, play: mdiPlay, plus: mdiPlus, plug: mdiPowerPlug,
  thermometer: mdiThermometer, toggle: mdiToggleSwitchOutline, humidity: mdiWaterPercent,
};

export function Icon(props: { path: string; class?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" class={props.class ?? "size-6"} fill="currentColor">
      <path d={props.path} />
    </svg>
  );
}
