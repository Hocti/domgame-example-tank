// The campaign: one drawn level per stage, read from `assets/stages/*.json` in file-name order
// before anything is on screen (`src/stages.ts`) and again on F5. Each was made once and is then
// edited by hand or in the level editor — a stage never changes between two plays of it.
import { parseLevel, type LevelDef } from './levels';

let list: readonly LevelDef[] = [];

/** The campaign's stages, in order. Empty until the files are read. */
export function campaignStages(): readonly LevelDef[] {
	return list;
}

/**
 * Put the stage files in play, `files` sorted by name. Every file is checked first: one that is
 * wrong changes nothing and throws, naming it.
 */
export function applyStages(files: readonly { name: string; text: string }[]): void {
	const read = files.map(({ name, text }) => {
		let json: unknown;
		try {
			json = JSON.parse(text);
		} catch (e) {
			throw new Error(`${name}: not JSON — ${(e as Error).message}`);
		}
		return parseLevel(json, name);
	});
	if (!read.length) throw new Error('assets/stages/ holds no stage');
	list = read;
}

/** What a stage's enemies are: a line-up, a number of bosses, or the giant robot. */
export function stageKind(level: LevelDef): { bosses: number; robot: boolean } {
	return { bosses: level.foes.filter((f) => f.boss || f.robot).length, robot: level.foes.some((f) => f.robot) };
}
