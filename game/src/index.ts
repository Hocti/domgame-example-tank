// tanks — a shell mounts the game by calling mountGame().
import { UIMaster } from 'domgameui';
import { ControlWrap } from 'controlwrap';
import { loadAssets } from 'platform_env';
import { initGameI18n, t } from './i18n';
import { initInput } from './input';
import { startFrameLoop } from './clock';
import { boot } from './app';
import { startAnalytics } from './analytics';
import { listenForCheats } from './cheats';
import { listenForTuningReload, loadTuning } from './tuning';
import { loadStages } from './stages';
import { initGameRoomPanel, roomPanelFrame } from './net/roomPanel';
import { initIconCache, preloadIcons } from './game/iconTextures';
import { prepareBlocks } from './game/render';
import './tank-ui.css';
import './components';
import './screens';

export async function mountGame(container: HTMLDivElement): Promise<void> {
	initGameI18n();
	// Root AGENTS.md #21: the asset index is complete before anything is on screen.
	try {
		await loadAssets();
		initIconCache();
		await Promise.all([loadTuning(), loadStages()]);
	} catch (error) {
		container.textContent = t('Could not load the game. Reload to try again.');
		throw error;
	}
	listenForTuningReload();
	listenForCheats();
	initInput();
	container.classList.add('tank-ui');
	const uim = UIMaster.create(container);
	const cw = ControlWrap.getInstance();
	// Root AGENTS.md #17: never a bare requestAnimationFrame — see `clock.ts`.
	startFrameLoop(() => {
		// While a menu or panel has focus only UI input is processed; the running match asks for all of it.
		const inputs = cw.update(!uim.wantGameInput());
		roomPanelFrame(inputs);
		uim.frameUpdate(inputs);
	});
	boot(uim);
	startAnalytics();
	initGameRoomPanel();
	void preloadIcons().catch((error) => console.warn('[assets] Will retry at match start', error));
	setTimeout(prepareBlocks, 0);
}
