// A drawn level in and out of a file: Export JSON writes the shape a campaign stage file has
// (`assets/stages/`), Import JSON reads one back. The browser's own download and file picker.
import { GAME_VERSION } from './identity';
import { levelJson, parseLevel, type LevelDef } from './game/levels';

/** The file name a level is saved under: its name, made safe for any file system. */
function fileName(level: LevelDef): string {
	const slug = level.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || level.id;
	return `${slug}.json`;
}

/** Download the level as a file, and put the same text on the clipboard where the browser lets it. Returns the file name. */
export function exportLevel(level: LevelDef): string {
	const text = levelJson(level, GAME_VERSION, new Date().toISOString());
	const name = fileName(level);
	const a = document.createElement('a');
	a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
	a.download = name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
	void navigator.clipboard?.writeText(text).catch(() => {});
	return name;
}

/** Ask for a level file. Resolves with the level read from it, undefined if none was picked; rejects, naming the file, on one that is not a level. */
export function importLevel(): Promise<LevelDef | undefined> {
	return new Promise((resolve, reject) => {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = '.json,application/json';
		input.addEventListener('cancel', () => resolve(undefined));
		input.addEventListener('change', () => {
			const file = input.files?.[0];
			if (!file) {
				resolve(undefined);
				return;
			}
			file.text().then((text) => {
				try {
					resolve(parseLevel(JSON.parse(text), file.name));
				} catch (e) {
					reject(e instanceof Error ? e : new Error(String(e)));
				}
			}, reject);
		});
		input.click();
	});
}
