import { expect, it, vi } from 'vitest';
import { Assets } from 'pixi.js';
import { assetUrl, loadAssets } from 'platform_env';
import { campaignConfig } from '../src/game/matchSetup';
import { bossResource, leaveMatch, loadTitle, preloadIcons, prepareMatch, TITLE_ICONS } from '../src/game/iconTextures';

vi.mock('pixi.js', () => ({
	Assets: {
		load: vi.fn(async (request: string | { src: string }) => ({
			url: typeof request === 'string' ? request : request.src,
		})),
		unload: vi.fn(async () => {}),
	},
}));

it('keeps the same boss through the shop, then releases its graphics and sound but keeps its data', async () => {
	await loadAssets();
	await loadTitle();
	expect(Assets.load).toHaveBeenCalledTimes(TITLE_ICONS.length);
	await preloadIcons();
	const report = vi.fn();
	await prepareMatch(campaignConfig(0), report);
	expect(() => bossResource('core.json')).toThrow();
	await prepareMatch(campaignConfig(7), report);
	const core = bossResource('core.json');
	const prow = bossResource('prow.svg');
	const calls = vi.mocked(Assets.load).mock.calls.length;
	await prepareMatch(campaignConfig(8), report);
	expect(Assets.load).toHaveBeenCalledTimes(calls);
	expect(Assets.unload).not.toHaveBeenCalled();
	expect(bossResource('prow.svg')).toBe(prow);
	await prepareMatch(campaignConfig(9), report);
	expect(Assets.unload).toHaveBeenCalledWith(assetUrl('boss/prow.svg'));
	expect(Assets.load).toHaveBeenCalledTimes(calls);
	await leaveMatch();
	expect(bossResource('core.json')).toBe(core);
	for (const media of ['core.svg', 'sounds.json', 'prow.svg']) {
		expect(() => bossResource(media)).toThrow();
	}
	expect(Assets.unload).toHaveBeenCalledTimes(3);
});
