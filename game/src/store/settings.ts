// The settings shape and the one store instance the whole game reads.
import { SettingsStore } from 'settings_store';
import type { Lang } from 'i18n';
import { storageKey } from '../identity';

/** What sits in a versus seat: nobody, a CPU of some level, or one of this machine's controllers. */
export type SeatChoice = { kind: 'off' } | { kind: 'cpu'; level: number } | { kind: 'pad'; controllerIndex: number };

export type GameSettings = {
	version: 1;
	/** '' = never chosen; resolved from the system locale at init. */
	language: Lang | '';
	audio: { se: number };
	/** How many campaign stages have been beaten; stage `cleared` is the next one to play. */
	campaign: { cleared: number };
	versus: { mapId: string; timeLimitSec: number; seats: SeatChoice[] };
};

export const DEFAULT_SETTINGS: GameSettings = {
	version: 1,
	language: '',
	audio: { se: 75 },
	campaign: { cleared: 0 },
	versus: {
		mapId: 'crossroads',
		timeLimitSec: 180,
		seats: [{ kind: 'off' }, { kind: 'cpu', level: 2 }, { kind: 'cpu', level: 2 }, { kind: 'cpu', level: 2 }],
	},
};

export const settings = new SettingsStore<GameSettings>(storageKey('settings:v1'), DEFAULT_SETTINGS, {
	writeDelay: 200,
});
