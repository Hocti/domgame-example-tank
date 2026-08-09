// tanks — the starting point for a private game that is its own mono repo.
//
// What this milestone proves, and what a fork of it must keep proving:
//
//   1. A shell mounts it through the same `mountGame(container)` every game exports, selected
//      with `pnpm play -G tanks`. The shell has no dependency on this package and never names it.
//   2. It imports a sibling package from its *own* repo (`tanks-test-repo`) by package name,
//      the same way it imports a framework library.
//   3. It owns its assets, its strings and its Steam application id — `assets/`, `locales/` and
//      `../.env`, all beside the game, all travelling with games/tanks/'s private git repo.
//
// Everything else — screens, netcode, input — is deliberately absent. Copy the pieces you need
// from games/multiplay-template, which is the fully wired reference.
import { loadAssets, assets } from 'platform_env';
import { HELLO } from 'tanks-test-repo';
import { initGameI18n, t } from './i18n';

export async function mountGame(container: HTMLDivElement): Promise<void> {
	initGameI18n(); // synchronous — every locale is compiled in; must precede the first render
	// Root AGENTS.md #21: the runtime asset index is complete before anything is on screen, in
	// every game, whether or not it loads an asset today. `assets()` is synchronous after this.
	await loadAssets();

	const root = document.createElement('div');
	root.className = 'flex h-full flex-col items-center justify-center gap-3 text-center';

	const title = document.createElement('h1');
	title.className = 'text-5xl font-bold text-accent';
	title.textContent = HELLO; // ← crossed the package boundary from games/tanks/test_repo

	const subtitle = document.createElement('p');
	subtitle.className = 'text-lg opacity-70';
	subtitle.textContent = t('tanks — a private game, in its own repo.');

	// Proof that this game's own asset tree was indexed, not some shared one.
	const indexed = document.createElement('p');
	indexed.className = 'text-sm opacity-50';
	indexed.textContent = t('{{count}} asset files indexed.', { count: assets().files().length });

	root.append(title, subtitle, indexed);
	container.append(root);
}
