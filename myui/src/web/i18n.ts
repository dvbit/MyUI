/**
 * Italian and English. The language follows this device (the Companion app
 * uses the phone's language), can be switched per device, and falls back to
 * Home Assistant's language.
 */
import { createSignal } from "solid-js";

const en = {
  on: "On",
  off: "Off",
  open: "Open",
  closed: "Closed",
  detected: "Detected",
  clear: "Clear",
  unavailable: "Unavailable",
  heating: "Heating",
  cooling: "Cooling",
  idle: "Idle",
  target: "Target",
  targetTemp: "Target temperature",
  currentTemp: "Current temperature",
  power: "On / Off",
  run: "Run",
  done: "Done",
  offline: "Reconnecting…",
  failed: "Home Assistant refused: {error}",
  hello: "Hi {name}",
  home: "Home",
  loading: "Loading your home…",
  empty: "Nothing to show here yet.",
  language: "Italiano",
  locked: "Locked",
  unlocked: "Unlocked",
  opening: "Opening",
  closing: "Closing",
  armed: "Armed",
  disarmed: "Disarmed",
  triggered: "Triggered",
  tabs: "Sections of the home",
  noTabs: "No tabs yet. Add areas in Home Assistant, or a tabs.yaml file.",
} as const;

type Key = keyof typeof en;

const it: Record<Key, string> = {
  on: "Acceso",
  off: "Spento",
  open: "Aperto",
  closed: "Chiuso",
  detected: "Rilevato",
  clear: "Libero",
  unavailable: "Non disponibile",
  heating: "Riscalda",
  cooling: "Raffresca",
  idle: "In pausa",
  target: "Obiettivo",
  targetTemp: "Temperatura desiderata",
  currentTemp: "Temperatura attuale",
  power: "Acceso / Spento",
  run: "Avvia",
  done: "Fatto",
  offline: "Riconnessione…",
  failed: "Home Assistant ha rifiutato: {error}",
  hello: "Ciao {name}",
  home: "Casa",
  loading: "Caricamento della casa…",
  empty: "Ancora niente da mostrare qui.",
  language: "English",
  locked: "Chiuso a chiave",
  unlocked: "Aperto",
  opening: "In apertura",
  closing: "In chiusura",
  armed: "Inserito",
  disarmed: "Disinserito",
  triggered: "In allarme",
  tabs: "Sezioni della casa",
  noTabs: "Ancora nessuna scheda. Aggiungi delle aree in Home Assistant, o un file tabs.yaml.",
};

/** A text from tabs.yaml: plain, or one per language (falls back to the other). */
export function text(v: string | { it?: string; en?: string } | undefined): string {
  if (v === undefined) return "";
  if (typeof v === "string") return v;
  return (lang() === "it" ? v.it ?? v.en : v.en ?? v.it) ?? "";
}

export type Lang = "it" | "en";
const STORAGE_KEY = "myui.lang";

function initial(): Lang {
  const saved = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
  if (saved === "it" || saved === "en") return saved;
  return navigator.language?.toLowerCase().startsWith("it") ? "it" : "en";
}

const [lang, setLangSignal] = createSignal<Lang>(initial());
export { lang };

export function setLang(l: Lang) {
  localStorage.setItem(STORAGE_KEY, l);
  setLangSignal(l);
  document.documentElement.lang = l;
}

export function t(key: Key, vars?: Record<string, string>): string {
  let s: string = (lang() === "it" ? it : en)[key];
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, v);
  return s;
}

const formatters = new Map<string, Intl.NumberFormat>();
export function formatNumber(n: number, digits = 1): string {
  const key = `${lang()}:${digits}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat(lang() === "it" ? "it-IT" : "en-GB", { maximumFractionDigits: digits });
    formatters.set(key, f);
  }
  return f.format(n);
}
