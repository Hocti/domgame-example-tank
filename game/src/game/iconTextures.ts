import { createAssetManager, type AssetGroup, type AssetProgress } from 'platform_env';
import { ITEMS } from './items';
import type { MatchConfig } from './types';

// Rasterise shared pickup art once. Only Pixi wraps these canvases in GPU textures.
const pickups: AssetGroup = {
	group: ITEMS.slice(1).map((item) => 'icons/' + item.icon + '.svg'),
	permanent: true,
};
const flat: AssetGroup = {
	group: [pickups, { folder: 'icons', filter: { includeExt: ['svg'] } }],
	permanent: true,
};
const boss: AssetGroup = { group: [{ file: 'boss/core.json', permanent: true }, 'boss/core.svg'] };
let manager: ReturnType<typeof createAssetManager>;

export function initIconCache(): void {
	manager = createAssetManager({
		async load(url) {
			if (url.endsWith('/sounds.json')) {
				const reply = await fetch(url);
				if (!reply.ok) throw new Error(url);
				return reply.json();
			}
			if (url.includes('/icons/')) {
				const image = new Image();
				image.src = url;
				await image.decode();
				const canvas = document.createElement('canvas');
				canvas.width = canvas.height = 128;
				canvas.getContext('2d')!.drawImage(image, 0, 0, 128, 128);
				return canvas;
			}
			const { Assets } = await import('pixi.js');
			return url.endsWith('.svg') ? Assets.load({ src: url, data: { resolution: 4 / 3 } }) : Assets.load(url);
		},
		async unload(url) {
			if (url.includes('/boss/') && !url.endsWith('/sounds.json'))
				await (await import('pixi.js')).Assets.unload(url);
		},
	});
}

export function prepareMatch(
	config: MatchConfig,
	report: (progress: AssetProgress) => void,
	mode: '2D' | '3D'
): Promise<void> {
	const groups: AssetGroup[] = [mode === '2D' ? flat : pickups];
	if (config.players.some((p) => p.boss)) {
		groups.push({ group: ['boss/sounds.json'] });
		if (mode === '2D') {
			groups.push(boss);
			if (config.players.some((p) => p.boss && !p.robot)) groups.push({ group: ['boss/prow.svg'] });
		}
	}
	return manager.swap('stage', groups, report);
}

export function leaveMatch(): Promise<void> {
	return manager.clear('stage');
}
export function bossResource<T>(name: string): T {
	return manager.get<T>('boss/' + name);
}
export function iconImage(name: string): HTMLCanvasElement {
	return manager.get<HTMLCanvasElement>('icons/' + name + '.svg');
}

const domUrls = new Map<string, string>();
export function loadedIconUrl(name: string): string | undefined {
	if (!manager?.has('icons/' + name + '.svg')) return undefined;
	let url = domUrls.get(name);
	if (!url) {
		url = iconImage(name).toDataURL();
		domUrls.set(name, url);
	}
	return url;
}
