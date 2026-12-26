// One cache for the whole game. UI and common icons stay resident across matches.
import { Assets, type Texture } from 'pixi.js';
import { createAssetManager, type AssetGroup, type AssetProgress } from 'platform_env';
import type { MatchConfig } from './types';

export const TITLE_ICONS = ['o-tank', 'w-cannon', 'o-tree', 'o-brick', 'o-rock'];
const title: AssetGroup = {
	group: TITLE_ICONS.map((name) => ({ file: 'icons/' + name + '.svg' })),
	permanent: true,
};
const common: AssetGroup = {
	group: [{ folder: 'icons', filter: { includeExt: ['svg'] } }],
	permanent: true,
};
const boss: AssetGroup = {
	group: [{ file: 'boss/core.json', permanent: true }, 'boss/core.svg', 'boss/sounds.json'],
};
const tankBoss: AssetGroup = { group: [boss, 'boss/prow.svg'] };
let manager: ReturnType<typeof createAssetManager>;

export async function loadTitle(): Promise<void> {
	manager = createAssetManager({
		load: (url) =>
			url.endsWith('.svg') ? Assets.load({ src: url, data: { resolution: 4 / 3 } }) : Assets.load(url),
		unload: (url) => Assets.unload(url),
	});
	await manager.swap('ui', title);
}

export function preloadIcons(): Promise<void> {
	return manager.preload('stage', common);
}

export function prepareMatch(config: MatchConfig, report: (progress: AssetProgress) => void): Promise<void> {
	const groups = [common];
	if (config.players.some((player) => player.boss && !player.robot)) groups.push(tankBoss);
	if (config.players.some((player) => player.robot)) groups.push(boss);
	return manager.swap('stage', groups, report);
}

export function leaveMatch(): Promise<void> {
	return manager.clear('stage');
}

export function bossResource<T>(name: string): T {
	return manager.get<T>('boss/' + name);
}

export function iconTexture(name: string): Texture {
	return manager.get<Texture>('icons/' + name + '.svg');
}

// DOM images share the permanent Pixi SVG raster, including on a network drop after preload.
const domUrls = new Map<string, string>();

export function loadedIconUrl(name: string): string | undefined {
	if (!manager?.has('icons/' + name + '.svg')) return undefined;
	let url = domUrls.get(name);
	if (!url) {
		const canvas = iconTexture(name).source.resource as HTMLCanvasElement;
		url = canvas.toDataURL();
		domUrls.set(name, url);
	}
	return url;
}
