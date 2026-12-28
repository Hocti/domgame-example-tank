// App-side i18n glue. Screens and components import `t` / `t2` from here, not from the package.
//
// The catalog is this game's own: `locales/all.csv` → `./generated/resources` (`pnpm i18n:sync`).
// A language switch re-renders by walking the DOM: every DguElement reads its strings through
// `t()` at render time, and panels with `suspendOnExit` stay mounted while hidden.
import { initI18n, setLanguage, getLanguage, onLanguageChange, isLang, detectDefaultLang, type Lang } from 'i18n';
import { systemLanguage } from 'platform_env';
import { resources } from './generated/resources';
import { settings } from './store/settings';

export { t, t2, LOCALES, LOCALE_NAMES, type Lang } from 'i18n';
export { getLanguage };

function refreshAllUI(): void {
	for (const el of document.querySelectorAll('*')) {
		const maybe = el as { requestUpdate?: () => void };
		if (typeof maybe.requestUpdate === 'function') maybe.requestUpdate();
	}
}

/** Called once from mountGame, before anything renders. */
export function initGameI18n(): void {
	const saved = settings.get().language;
	initI18n(resources, isLang(saved) ? saved : detectDefaultLang(systemLanguage()));
	onLanguageChange(refreshAllUI);
}

export function changeLanguage(lang: Lang): void {
	settings.set({ language: lang });
	setLanguage(lang);
}
