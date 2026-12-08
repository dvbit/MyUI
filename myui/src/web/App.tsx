import { For, Show } from "solid-js";
import { lang, setLang, t } from "./i18n";
import { Section, TabBar } from "./layout";
import { home, lastError, online, selectTab } from "./store";

export function App() {
  const greeting = () => {
    const name = home.user?.displayName ?? home.user?.name;
    return name ? t("hello", { name: name.split(" ")[0]! }) : t("home");
  };

  return (
    <div class="app" data-tab={home.tab ?? undefined}>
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

      <Show when={home.tabs.length}>
        <TabBar tabs={home.tabs} current={home.tab} onSelect={selectTab} />
      </Show>

      <main class="tab-surface">
        <Show when={home.ready} fallback={<p class="muted">{t("loading")}</p>}>
          <Show when={home.tabs.length} fallback={<p class="muted">{t("noTabs")}</p>}>
            <Show when={home.view} fallback={<p class="muted">{t("loading")}</p>}>
              <Show when={home.view!.sections.length} fallback={<p class="muted">{t("empty")}</p>}>
                <For each={home.view!.sections}>{(s) => <Section section={s} />}</For>
              </Show>
            </Show>
          </Show>
        </Show>
      </main>
    </div>
  );
}
