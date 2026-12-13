// The icons of `assets/icons/` as pixi textures: each SVG is decoded once and drawn into a canvas,
// so a sprite never waits on an image. Loaded before a match's first frame (`TanksRenderer.ready`).
import { Texture } from 'pixi.js';
import { assetUrl, assets } from 'platform_env';

/** Pixels each icon is drawn at: a cell is 64 on screen at zoom 1, and the camera zooms in to 2×. */
const SIZE = 128;

const textures = new Map<string, Texture>();
let loading: Promise<void> | undefined;

async function load(path: string, name: string): Promise<void> {
	const img = new Image();
	img.src = assetUrl(path);
	await img.decode();
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = SIZE;
	canvas.getContext('2d')!.drawImage(img, 0, 0, SIZE, SIZE);
	textures.set(name, Texture.from(canvas));
}

export function loadIconTextures(): Promise<void> {
	loading ??= Promise.all(
		assets()
			.files('icons', { includeExt: ['svg'] })
			.map((file) => load(file.path, file.name.slice(0, -4)))
	).then(() => undefined);
	return loading;
}

export function iconTexture(name: string): Texture {
	const texture = textures.get(name);
	if (!texture)
		throw new Error(`no icon "${name}": assets/icons/${name}.svg is missing, or the icons are not loaded yet`);
	return texture;
}
