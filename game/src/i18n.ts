// App-side i18n glue. Screens/components import `t` (and `t2`) from here, not from the
// package, so the language plumbing has exactly one place to live.
//
// The catalog is this game's own: `games/tanks/game/locales/all.csv` → `./generated/resources`
// (via `pnpm i18n:sync`, which finds this package because it depends on `i18n` — no config edit
// anywhere). Nothing is shared with the other games: a string only reaches this bundle if some
// file under games/tanks/ or a shared package asks for it.
//
// Deliberately simpler than games/multiplay-template's copy: there is no `settings_store` yet,
// so the chosen language is not persisted and is re-detected from the system every launch. When
// this game grows a settings screen, copy that file's `changeLanguage` and its `refreshAllUI`.
import { initI18n, detectDefaultLang } from 'i18n';
import { resources } from './generated/resources';

export { t, t2, LOCALES, LOCALE_NAMES, getLanguage, setLanguage, type Lang } from 'i18n';

/** Called once from mountGame, before anything renders. */
export function initGameI18n(): void {
	initI18n(resources, detectDefaultLang());
}
