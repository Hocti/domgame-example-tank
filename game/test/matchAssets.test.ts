import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Assets } from 'pixi.js';
import { assetUrl, loadAssets } from 'platform_env';
import { campaignConfig } from '../src/game/matchSetup';
import { bossResource, leaveMatch, initIconCache, prepareMatch } from '../src/game/iconTextures';

vi.mock('pixi.js', () => ({
	Assets: {
		load: vi.fn(async (request: string | { src: string }) => ({
			url: typeof request === 'string' ? request : request.src,
		})),
		unload: vi.fn(async () => {}),
	},
}));

beforeEach(() => {
	vi.clearAllMocks();
	vi.spyOn(HTMLImageElement.prototype, 'decode').mockResolvedValue(undefined);
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
		drawImage: vi.fn(),
	} as never);
});
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it('loads boss sound without any Pixi art in 3D', async () => {
	await loadAssets();
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new Response('{}'))
	);
	initIconCache();
	await prepareMatch(campaignConfig(4), vi.fn(), '3D');
	expect(bossResource('sounds.json')).toEqual({});
	expect(() => bossResource('core.svg')).toThrow();
	expect(Assets.load).not.toHaveBeenCalled();
	await leaveMatch();
	expect(() => bossResource('sounds.json')).toThrow();
});

it('keeps the same boss through the shop, then releases its graphics and sound but keeps its data', async () => {
	await loadAssets();
	initIconCache();
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new Response('{}'))
	);
	const report = vi.fn();
	await prepareMatch(campaignConfig(0), report, '2D');
	expect(() => bossResource('core.json')).toThrow();
	await prepareMatch(campaignConfig(4), report, '2D');
	const core = bossResource('core.json');
	const prow = bossResource('prow.svg');
	const calls = vi.mocked(Assets.load).mock.calls.length;
	await prepareMatch(campaignConfig(9), report, '2D');
	expect(Assets.load).toHaveBeenCalledTimes(calls);
	expect(Assets.unload).not.toHaveBeenCalled();
	expect(bossResource('prow.svg')).toBe(prow);
	await prepareMatch(campaignConfig(14), report, '2D');
	expect(Assets.unload).toHaveBeenCalledWith(assetUrl('boss/prow.svg'));
	expect(Assets.load).toHaveBeenCalledTimes(calls);
	await leaveMatch();
	expect(bossResource('core.json')).toBe(core);
	for (const media of ['core.svg', 'sounds.json', 'prow.svg']) {
		expect(() => bossResource(media)).toThrow();
	}
	expect(Assets.unload).toHaveBeenCalledTimes(2);
});
