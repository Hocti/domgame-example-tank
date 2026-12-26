// The game's pictures: one SVG per icon in `assets/icons/`, named for what it shows — `w-` a
// weapon, `t-` a tyre, `i-` an item, `o-` something on the map, `fx-` an effect, `ui-` the rest.
// Replace a file to change a picture; nothing here knows what is drawn in it. Every player-facing
// picture comes from there, never from an emoji: those look different on every machine
// (`test/icons.test.ts` holds that).
import { html } from 'domgameui';
import { loadedIconUrl } from './game/iconTextures';
import { assetUrl } from 'platform_env';

export function iconUrl(name: string): string {
	return loadedIconUrl(name) ?? assetUrl(`icons/${name}.svg`);
}

/** An icon set in a line of text: it takes the size of the text around it. */
export function icon(name: string, cls = '') {
	return html`<img
		class="inline-block h-[1.15em] w-[1.15em] shrink-0 align-[-0.22em] ${cls}"
		src=${iconUrl(name)}
		alt=""
		draggable="false"
	/>`;
}

/** The same, for DOM built by hand: `size` is a CSS length. */
export function iconElement(name: string, size: string): HTMLImageElement {
	const img = document.createElement('img');
	img.src = iconUrl(name);
	img.alt = '';
	img.draggable = false;
	img.style.cssText = `width:${size};height:${size};pointer-events:none`;
	return img;
}
