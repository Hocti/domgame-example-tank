// The levels drawn on this machine, kept apart from the settings so that neither can crowd the
// other out of storage.
import { SettingsStore } from 'settings_store';
import { t } from '../i18n';
import { storageKey } from '../identity';
import { blankLevel, type LevelDef } from '../game/levels';

type LevelShelf = { version: 1; levels: LevelDef[] };

const shelf = new SettingsStore<LevelShelf>(storageKey('levels:v1'), { version: 1, levels: [] }, { writeDelay: 200 });

export function myLevels(): readonly LevelDef[] {
	return shelf.get().levels;
}

/** A copy to work on: nothing reaches the shelf until `saveLevel`. */
export function loadLevel(id: string): LevelDef | undefined {
	const level = myLevels().find((l) => l.id === id);
	return level && structuredClone(level);
}

export function saveLevel(level: LevelDef): void {
	const levels = myLevels().filter((l) => l.id !== level.id);
	shelf.set({ levels: [...levels, structuredClone(level)].sort((a, b) => a.id.localeCompare(b.id)) });
}

export function deleteLevel(id: string): void {
	shelf.set({ levels: myLevels().filter((l) => l.id !== id) });
}

/** A fresh, saved, empty level. Ids sort in the order the levels were made. */
export function newLevel(): LevelDef {
	const id = `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
	const level = blankLevel(id, t('Level {{n}}', { n: myLevels().length + 1 }));
	saveLevel(level);
	return level;
}

/**
 * Whose levels can be played here, one shelf per author. Only this machine's own for now; a room
 * will add a shelf for each player in it.
 */
export function levelShelves(): { name: string; levels: readonly LevelDef[] }[] {
	return myLevels().length ? [{ name: t('My levels'), levels: myLevels() }] : [];
}
