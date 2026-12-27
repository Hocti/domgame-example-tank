// The settings shape and the one store instance the whole game reads.
import { SettingsStore } from 'settings_store';
import type { mappingGroup } from 'controlwrap';
import type { Lang } from 'i18n';
import { storageKey } from '../identity';
import type { Difficulty, Ups } from '../game/types';

/** Keyboard seats the game ships a key cluster for (`input.ts`). */
export const MAX_KEYBOARD_PLAYERS = 4;
/** The on-screen sticks and buttons a player can move and resize (Settings › Controls › Touch layout). */
export const TOUCH_PARTS = ['move', 'aim', 'fire', 'special', 'dash', 'bomb'] as const;
export type TouchPart = (typeof TOUCH_PARTS)[number];
/** Where one on-screen control sits: its centre in percent of the screen, and its size in percent. */
export type TouchSpot = { x: number; y: number; size: number };

export const DEFAULT_TOUCH_LAYOUT: Record<TouchPart, TouchSpot> = {
	move: { x: 12, y: 76, size: 100 },
	aim: { x: 87, y: 76, size: 100 },
	fire: { x: 70, y: 84, size: 100 },
	dash: { x: 70, y: 61, size: 100 },
	special: { x: 70, y: 41, size: 100 },
	bomb: { x: 86, y: 32, size: 100 },
};

/**
 * A `Kit` as it is kept: weapons and tyres by their keys (`WeaponKey`, `TireKey`), because their
 * numbers move whenever gear is added or taken out. '' for an empty special or bomb slot. `bomb`
 * and `melee` (the blow weapons owned) are absent in a save from before they were carried.
 */
export type SavedKit = {
	weapon: string;
	special: string;
	rounds: number;
	tire: string;
	bomb?: string;
	melee?: string[];
};

/**
 * What one player starts a campaign stage with (`store/campaign.ts`). `shopped`: the permanent
 * upgrades already bought in the shop since the last clear — one of each per visit.
 */
export type SavedSeat = { money: number; kit: SavedKit; hp: number; ups: Ups; shopped?: (keyof Ups)[] };

/** One controller's mapping as the player left it, keyed by `input.ts`'s `mappingKey`. */
export type SavedMapping = { key: string; mapping: mappingGroup };

export type GameSettings = {
	version: 1;
	/** '' = never chosen; resolved from the system locale at init. */
	language: Lang | '';
	audio: { se: number };
	/**
	 * `cleared`: how many campaign stages have been beaten; stage `cleared` is the next one to play.
	 * `runs[i]`: what each player starts stage `i` with — the last clear of the stage before, and
	 * what the shop after it sold. `coop`: the stages are played by several players at this machine.
	 */
	campaign: { cleared: number; runs: (SavedSeat[] | null)[]; coop: boolean };
	/** How a campaign stage or a drawn level plays: the enemies' strength and how well the CPUs play. */
	difficulty: Difficulty;
	/** `cpus` CPU tanks of level `cpuLevel` fill the corners the players who joined leave free. */
	/** `mode`, `scoreTarget`, `scoreHp`: last tank standing, or a score match and its two settings (`VersusRules`). */
	versus: {
		mapId: string;
		timeLimitSec: number;
		lives: number;
		cpus: number;
		cpuLevel: number;
		mode: 'last' | 'score';
		scoreTarget: number;
		scoreHp: number;
	};
	controls: {
		/** How many players share the keyboard, 1..`MAX_KEYBOARD_PLAYERS`. */
		keyboardPlayers: number;
		/** A list, not a map: the store deep-merges, and a reset has to be able to drop an entry. */
		mappings: SavedMapping[];
		/** Firing with nothing aiming turns the turret to the weakest enemy in a clear line (`TankInput.auto`). */
		autoAim: boolean;
		/** A weapon or tyre picked up is put on at once. Off: it is owned, and what is in use stays (`TankInput.keep`). */
		autoEquip: boolean;
	};
	touch: {
		/** 'auto' shows the on-screen controls on a touch screen. */
		mode: 'auto' | 'on' | 'off';
		/** Percent. */
		size: number;
		/** Percent. */
		opacity: number;
		layout: Record<TouchPart, TouchSpot>;
	};
	/** Camera zoom, percent of the default cell size. */
	view: { zoom: number };
	/** Each controller seat's own name, at its slot (K1–K4 = 0–3, G1–G4 = 4–7). '' or absent = "Keyboard1"…. */
	seatNames: string[];
	online: {
		mic: boolean;
		languages: string[];
		savedHosts: { server: string; id: string; name: string; lastRoom: string }[];
		savedRooms: { server: string; id: string; name: string; favorite: boolean; watch: boolean; joined: number }[];
		/** '' = never chosen: a name is made up for the session. */
		name: string;
		/** Legacy identity token, migrated to its own browser storage key. */
		clientKey: string;
		/** Legacy fixed room key, migrated to its own browser storage key. */
		fixedRoomKey: string;
		/** A signalling server of the player's own choosing. '' = the game's (`identity.ts`). */
		server: string;
		/** A TURN relay of the player's own. Used once all three are filled in. */
		turn: { url: string; username: string; credential: string };
	};
};

export const DEFAULT_SETTINGS: GameSettings = {
	version: 1,
	language: '',
	audio: { se: 75 },
	campaign: { cleared: 0, runs: [], coop: false },
	difficulty: 'normal',
	versus: {
		mapId: 'river',
		timeLimitSec: 180,
		lives: 1,
		cpus: 3,
		cpuLevel: 2,
		mode: 'score',
		scoreTarget: 10,
		scoreHp: 50,
	},
	controls: { keyboardPlayers: 2, mappings: [], autoAim: false, autoEquip: true },
	touch: { mode: 'auto', size: 100, opacity: 70, layout: DEFAULT_TOUCH_LAYOUT },
	view: { zoom: 100 },
	seatNames: [],
	online: {
		mic: false,
		languages: [],
		savedHosts: [],
		savedRooms: [],
		name: '',
		clientKey: '',
		fixedRoomKey: '',
		server: '',
		turn: { url: '', username: '', credential: '' },
	},
};

export const settings = new SettingsStore<GameSettings>(storageKey('settings:v1'), DEFAULT_SETTINGS, {
	writeDelay: 200,
});
