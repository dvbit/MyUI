import {
  mdiCheck, mdiCoffeeMaker, mdiDoorClosed, mdiDoorOpen, mdiFan, mdiFlash, mdiGauge, mdiHomeThermometerOutline,
  mdiLightbulbOutline, mdiLightbulbOn, mdiMinus, mdiPalette, mdiPlay, mdiPlus, mdiPowerPlug, mdiThermometer,
  mdiToggleSwitchOutline, mdiWaterPercent, mdiLock, mdiLockOpenVariant, mdiShieldHomeOutline, mdiSofaOutline,
  mdiMotionSensor, mdiSmokeDetectorVariant, mdiWeatherNight, mdiHomeOutline, mdiLightningBolt,
} from "@mdi/js";

export const icons = {
  check: mdiCheck, coffee: mdiCoffeeMaker, doorClosed: mdiDoorClosed, doorOpen: mdiDoorOpen, fan: mdiFan,
  flash: mdiFlash, gauge: mdiGauge, climate: mdiHomeThermometerOutline, lightOff: mdiLightbulbOutline,
  lightOn: mdiLightbulbOn, minus: mdiMinus, scene: mdiPalette, play: mdiPlay, plus: mdiPlus, plug: mdiPowerPlug,
  thermometer: mdiThermometer, toggle: mdiToggleSwitchOutline, humidity: mdiWaterPercent,
  lock: mdiLock, lockOpen: mdiLockOpenVariant, shield: mdiShieldHomeOutline, motion: mdiMotionSensor,
  smoke: mdiSmokeDetectorVariant,
};

/** Icons a tab may name in tabs.yaml (`icon:`). A small set on purpose: each one is bundled. */
export const tabIcons: Record<string, string> = {
  room: mdiSofaOutline, safety: mdiShieldHomeOutline, comfort: mdiHomeThermometerOutline, night: mdiWeatherNight,
  home: mdiHomeOutline, lights: mdiLightbulbOutline, energy: mdiLightningBolt, scenes: mdiPalette,
};

export function Icon(props: { path: string; class?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" class={props.class ?? "size-6"} fill="currentColor">
      <path d={props.path} />
    </svg>
  );
}
