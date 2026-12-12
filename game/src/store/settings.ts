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
	versus: { mapId: string; timeLimitSec: number; lives: number; seats: SeatChoice[] };
	/** Who plays on this machine: a controller index per player, −1 for nobody. Fills the versus seats in order. */
	controls: { players: number[] };
	touch: {
		/** 'auto' shows the on-screen controls on a touch screen. */
		mode: 'auto' | 'on' | 'off';
		/** 'tyre': a throttle slider and turn buttons while a tank-steered tyre is on; 'stick': always a stick. */
		steering: 'tyre' | 'stick';
		/** Percent. */
		size: number;
		/** Percent. */
		opacity: number;
	};
	/** Camera zoom, percent of the default cell size. */
	view: { zoom: number };
};

export const DEFAULT_SETTINGS: GameSettings = {
	version: 1,
	language: '',
	audio: { se: 75 },
	campaign: { cleared: 0 },
	versus: {
		mapId: 'river',
		timeLimitSec: 180,
		lives: 1,
		seats: [{ kind: 'off' }, { kind: 'cpu', level: 2 }, { kind: 'cpu', level: 2 }, { kind: 'cpu', level: 2 }],
	},
	controls: { players: [-1, -1, -1, -1] },
	touch: { mode: 'auto', steering: 'tyre', size: 100, opacity: 70 },
	view: { zoom: 100 },
};

export const settings = new SettingsStore<GameSettings>(storageKey('settings:v1'), DEFAULT_SETTINGS, {
	writeDelay: 200,
});
