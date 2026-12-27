/// <reference types="node" />
// @vitest-environment node
// The fence round `assets/icons/`: every picture the code asks for is a file there, and no emoji
// stands in for one — an emoji is a different drawing on every machine.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { ITEMS, NO_SPECIAL, TIRES, WEAPONS } from '../src/game/items';

const root = process.cwd();
const icons = new Set(
	readdirSync(join(root, 'assets', 'icons'))
		.filter((f) => f.endsWith('.svg'))
		.map((f) => f.slice(0, -4))
);

function sources(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
		return entry.name.endsWith('.ts') ? [path] : [];
	});
}

const files = [...sources(join(root, 'src')), join(root, 'locales', 'all.csv')];
/** A character drawn as a colour picture by default, or anything made into one by the emoji selector. */
const EMOJI = /\p{Emoji_Presentation}|️/u;
/** An icon's name, as a string in the code: `w-cannon`, `ui-lock`. Tailwind's width classes share the `w-` prefix. */
const ICON_NAME = /['"`]((?:w|t|i|o|fx|ui)-(?!(?:full|screen|auto|fit|min|max|px)['"`])[A-Za-z]+)['"`]/g;

describe('icons', () => {
	it('has a file for every weapon, tyre and item', () => {
		const wanted = [...WEAPONS, ...TIRES, ...ITEMS.slice(1)].map((def) => def.icon).concat(NO_SPECIAL);
		expect(wanted.filter((name) => !icons.has(name))).toEqual([]);
	});

	it('has a file for every icon the code names — add assets/icons/<name>.svg', () => {
		const missing = files.flatMap((file) =>
			[...readFileSync(file, 'utf8').matchAll(ICON_NAME)]
				.filter((m) => !icons.has(m[1]!))
				.map((m) => `${file.slice(root.length + 1)}: ${m[1]}`)
		);
		expect(missing).toEqual([]);
	});

	it('uses no emoji as a picture — draw an icon in assets/icons/ and show it with icon() / iconTexture()', () => {
		const found = files.flatMap((file) =>
			readFileSync(file, 'utf8')
				.split('\n')
				.flatMap((line, n) =>
					// Voice language labels deliberately use pairs of regional indicators.
					EMOJI.test(
						file.endsWith('voiceLanguages.ts') ? line.replace(/\p{Regional_Indicator}{2}/gu, '') : line
					)
						? [`${file.slice(root.length + 1)}:${n + 1}: ${line.trim()}`]
						: []
				)
		);
		expect(found).toEqual([]);
	});

	it('every file is an SVG of the size the renderer draws it at', () => {
		for (const name of icons) {
			const svg = readFileSync(join(root, 'assets', 'icons', `${name}.svg`), 'utf8');
			expect(svg, name).toMatch(
				/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 96 96" width="96" height="96">/
			);
		}
	});
});
