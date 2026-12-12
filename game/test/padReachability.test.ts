// Root AGENTS.md rule 13 — "no element is an island" — on the real screens, by machine.
// `auditReachability` presses real navigation through UIMaster and lists every control the
// cursor never lands on. A new screen or panel belongs in here.
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { UIMaster, auditReachability, describeElement, formatReachability } from 'domgameui';
import { initGameI18n, changeLanguage } from '../src/i18n';
import { initInput } from '../src/input';
import { TanksGame } from '../src/game/TanksGame';
import { campaignConfig, versusConfig } from '../src/game/matchSetup';
import { deleteLevel, myLevels, newLevel } from '../src/store/levels';
import { settings } from '../src/store/settings';
import '../src/components';
import '../src/screens';

const settle = () => new Promise((r) => setTimeout(r, 120));

async function show(kind: 'main' | 'panel', tag: string, props: Record<string, unknown> = {}): Promise<HTMLElement> {
	const el = document.createElement(tag);
	Object.assign(el, props);
	if (kind === 'main') await UIMaster.instance.showMain(el as never);
	else await UIMaster.instance.showPanel(el as never);
	await settle();
	return el;
}

async function expectNoIslands(root: Element, count: number): Promise<void> {
	const r = await auditReachability(root);
	expect(r.selectable.length, formatReachability(r)).toBe(count);
	expect(r.unreachable.map(describeElement), formatReachability(r)).toEqual([]);
}

beforeAll(() => {
	localStorage.clear();
	initGameI18n();
	changeLanguage('en');
	initInput();
	UIMaster._resetForTest();
	const div = document.createElement('div');
	document.body.appendChild(div);
	UIMaster.create(div as HTMLDivElement);
});

afterEach(async () => {
	for (const level of [...myLevels()]) deleteLevel(level.id);
	await UIMaster.instance.closeAllPanel();
	await UIMaster.instance.showMain(undefined);
});

describe('every control is reachable on a pad', () => {
	it('main menu', async () => {
		await expectNoIslands(await show('main', 'app-mainmenu'), 5);
	});

	it('stage select: the campaign, locked stages included, and the drawn levels', async () => {
		await expectNoIslands(await show('main', 'app-campaign'), 10);
		newLevel();
		await expectNoIslands(await show('main', 'app-campaign', { tab: 1 }), 5);
	});

	it('level editor: the list of levels and the editor menu', async () => {
		const level = newLevel();
		await expectNoIslands(await show('main', 'app-levels'), 3);
		const editor = await show('main', 'app-editor', { levelId: level.id });
		await expectNoIslands(await show('panel', 'app-editor-menu', { editor }), 8);
	});

	it('versus setup', async () => {
		await expectNoIslands(await show('main', 'app-versus'), 9);
		newLevel();
		await expectNoIslands(await show('main', 'app-versus'), 10);
	});

	it('settings', async () => {
		await expectNoIslands(await show('panel', 'app-settings'), 4);
	});

	it('controls', async () => {
		await expectNoIslands(await show('panel', 'app-controls'), 7);
	});

	it('how to play', async () => {
		await expectNoIslands(await show('panel', 'app-howto', { controllerIndex: 0 }), 6);
	});

	it('pause menu', async () => {
		await expectNoIslands(await show('panel', 'app-pause', { game: {} }), 4);
	});

	it('result, after a campaign win and after a versus match', async () => {
		const campaign = campaignConfig(0);
		const won = new TanksGame(campaign).fullState;
		won.winner = 0;
		await expectNoIslands(await show('panel', 'app-result', { config: campaign, state: won }), 4);
		expect(settings.get().campaign.cleared).toBe(1);
		await UIMaster.instance.closeAllPanel();

		const versus = versusConfig('meadow', 0, [
			{ kind: 'pad', controllerIndex: 0 },
			{ kind: 'cpu', level: 1 },
		]);
		await expectNoIslands(
			await show('panel', 'app-result', { config: versus, state: new TanksGame(versus).fullState }),
			3
		);
	});
});
