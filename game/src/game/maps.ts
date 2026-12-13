// A map is generated from a recipe and the match seed (`mapgen.ts`), so the same arena style
// plays out differently every match. The generated layout is text, one character per cell —
// tests write maps in the same legend by hand:
//
//   .  floor            T  tree           B  brick wall      R  rock
//   ~  water            #  steel pillar   @  turret          $  shop stall (see `stalls`)
//   I  ice              L  lava           %  mud             =  electric strip
//   ^ > v <  conveyor   O  teleporter (pairs, in reading order)
//   +  rail             X  station — a rail line is one unbroken run of `+` between two `X`
//   1-4  spawn corners  and a lowercase letter is an item lying on the ground (ITEM_CHARS).
//
// Edge walls sit on the line between two cells, not in a cell, and are listed separately.
import { t2 } from '../i18n';
import { TUNE } from './constants';
import { Item } from './items';

export type MapDef = {
	id: string;
	name: string;
	rows: readonly string[];
	/** What each `$` sells, in reading order. */
	stalls: readonly number[];
	w: number;
	h: number;
	/** `Wall` bits per cell; absent for a map with no edge walls. */
	walls?: readonly number[];
	/** The item in each cell; absent to read the lowercase letters of `rows` instead. */
	items?: readonly number[];
};

export const ITEM_CHARS: Record<string, number> = {
	c: Item.coin,
	n: Item.cash,
	g: Item.gem,
	h: Item.heart,
	e: Item.battery,
	r: Item.regenUp,
	p: Item.mpUp,
	u: Item.hpUp,
};

/** How to build an arena. Every count is "up to": a feature that finds no room is left out. */
export type Recipe = {
	id: string;
	name: string;
	w: number;
	h: number;
	/** Share of all cells that start as tree, brick, rock, steel or turret. Kept at or under half. */
	blocks: number;
	/** Relative weights of tree / brick / rock among the blocks. */
	mix: readonly [number, number, number];
	steel: number;
	river: boolean;
	ponds: number;
	mud: number;
	ice: number;
	lava: number;
	zap: number;
	belts: number;
	turrets: number;
	shops: number;
	teleports: number;
	rail: boolean;
};

const none = {
	steel: 0,
	river: false,
	ponds: 0,
	mud: 0,
	ice: 0,
	lava: 0,
	zap: 0,
	belts: 0,
	turrets: 0,
	shops: 0,
	teleports: 0,
	rail: false,
};

export const RECIPES: readonly Recipe[] = [
	{ ...none, id: 'meadow', name: t2('Meadow'), w: 15, h: 11, blocks: 0.38, mix: [6, 3, 1], mud: 2, shops: 1 },
	{
		...none,
		id: 'ruins',
		name: t2('Ruins'),
		w: 15,
		h: 13,
		blocks: 0.44,
		mix: [2, 6, 2],
		steel: 0.02,
		mud: 2,
		zap: 2,
		shops: 1,
	},
	{
		...none,
		id: 'river',
		name: t2('River Crossing'),
		w: 17,
		h: 13,
		blocks: 0.4,
		mix: [4, 3, 2],
		river: true,
		ponds: 1,
		mud: 2,
		zap: 2,
		turrets: 1,
		shops: 2,
		teleports: 1,
	},
	{
		...none,
		id: 'factory',
		name: t2('Factory'),
		w: 17,
		h: 13,
		blocks: 0.4,
		mix: [1, 5, 3],
		steel: 0.03,
		ice: 1,
		lava: 1,
		zap: 4,
		belts: 3,
		turrets: 2,
		shops: 2,
		rail: true,
	},
	{
		...none,
		id: 'swamp',
		name: t2('Swamp'),
		w: 17,
		h: 15,
		blocks: 0.36,
		mix: [6, 2, 2],
		ponds: 3,
		mud: 5,
		zap: 2,
		turrets: 2,
		shops: 1,
		teleports: 1,
	},
	{
		...none,
		id: 'fortress',
		name: t2('Fortress'),
		w: 19,
		h: 15,
		blocks: 0.45,
		mix: [2, 5, 3],
		steel: 0.03,
		mud: 2,
		lava: 2,
		zap: 4,
		turrets: 4,
		shops: 2,
		teleports: 1,
	},
	{
		...none,
		id: 'inferno',
		name: t2('Inferno'),
		w: 19,
		h: 15,
		blocks: 0.4,
		mix: [2, 3, 4],
		mud: 3,
		ice: 1,
		lava: 4,
		zap: 6,
		belts: 2,
		turrets: 6,
		shops: 2,
		rail: true,
	},
	// Open ground and cover the boss flattens as it comes: nothing in it can stop a hull three cells across.
	{ ...none, id: 'arena', name: t2('Proving Ground'), w: 17, h: 13, blocks: 0.3, mix: [4, 4, 2] },
	// Three bosses from three corners: room to run between them, and cover none of them minds.
	{ ...none, id: 'colosseum', name: t2('Colosseum'), w: 25, h: 25, blocks: 0.3, mix: [4, 4, 2] },
	// The giant robot's: wide enough to run from its fists and round its back, walls it walks through.
	{ ...none, id: 'foundry', name: t2('Foundry'), w: 25, h: 21, blocks: 0.28, mix: [1, 6, 3] },
];

export function getRecipe(id: string): Recipe {
	const recipe = RECIPES.find((r) => r.id === id);
	if (!recipe) throw new Error(`unknown map "${id}"`);
	return recipe;
}

/** One enemy of a campaign stage or of a drawn level. */
export type Foe = {
	/** 1 ordinary, 2 seasoned, 3 elite: how well it plays (the CPU level) and how hard it is (`foeGrade`). */
	level: number;
	hp: number;
	/** How many enemies must be destroyed before this one rolls out; 0 = there from the start. */
	after: number;
};

/**
 * `bosses`: the stage is that many bosses instead of a line-up of `foes` — one alone in the middle
 * of the arena, several in the corners the player does not start in. `robot`: the boss is the
 * giant robot (`robot.ts`).
 */
export type Stage = { mapId: string; foes: readonly Foe[]; bosses?: number; robot?: boolean };

const foe = (level: number, hp: number, after = 0): Foe => ({ level, hp, after });

/**
 * What a grade of enemy (`Foe.level`) brings to a fight: its armour, and the share of the usual
 * damage its hits do with the very weapon a player holds. `objects.csv`'s `FOE*` rows.
 */
export function foeGrade(level: number): { armor: number; power: number } {
	const grade = Math.max(1, Math.min(3, level)) as 1 | 2 | 3;
	return { armor: TUNE[`FOE${grade}_ARMOR`], power: TUNE[`FOE${grade}_POWER`] };
}

/**
 * The campaign: destroy every enemy on a map, inside `SOLO_TIME_LIMIT`, to unlock the next. A stage opens with a few
 * enemies that fall quickly; tougher ones roll out as they do. At most three start on the field,
 * and elites wait for the last two stages before the bosses. **tuning**
 */
export const STAGES: readonly Stage[] = [
	{ mapId: 'meadow', foes: [foe(1, 15), foe(1, 15), foe(1, 30, 1)] },
	{ mapId: 'ruins', foes: [foe(1, 18), foe(1, 18), foe(1, 30, 1), foe(2, 40, 2)] },
	{ mapId: 'river', foes: [foe(1, 15), foe(1, 15), foe(1, 15), foe(2, 35, 2), foe(2, 50, 3)] },
	{ mapId: 'factory', foes: [foe(1, 18), foe(1, 18), foe(2, 18), foe(2, 40, 2), foe(2, 55, 3)] },
	{ mapId: 'swamp', foes: [foe(1, 18), foe(2, 18), foe(2, 18), foe(2, 35, 1), foe(2, 60, 3)] },
	{
		mapId: 'fortress',
		foes: [foe(2, 18), foe(2, 18), foe(2, 18), foe(2, 35, 2), foe(2, 50, 3), foe(3, 75, 4)],
	},
	{
		mapId: 'inferno',
		foes: [foe(2, 20), foe(2, 20), foe(2, 20), foe(3, 40, 1), foe(3, 55, 2), foe(3, 100, 4)],
	},
	{ mapId: 'arena', foes: [], bosses: 1 },
	{ mapId: 'colosseum', foes: [], bosses: 3 },
	{ mapId: 'foundry', foes: [], bosses: 1, robot: true },
];

/**
 * Ready-made enemy line-ups a drawn level picks from. The names are a selector's values, so they
 * hold no comma — in any language.
 */
export const FOE_PRESETS: readonly { name: string; foes: readonly Foe[] }[] = [
	{ name: t2('2 weak'), foes: [foe(1, 15), foe(1, 15)] },
	{ name: t2('3 weak + 1 tough'), foes: [foe(1, 18), foe(1, 18), foe(1, 18), foe(2, 50, 2)] },
	{ name: t2('5 in waves'), foes: [foe(2, 18), foe(2, 18), foe(2, 30, 1), foe(2, 40, 2), foe(3, 60, 3)] },
	{
		name: t2('6 in waves + a boss'),
		foes: [foe(2, 20), foe(2, 20), foe(2, 20), foe(2, 35, 1), foe(3, 40, 2), foe(3, 55, 3), foe(3, 110, 5)],
	},
	{ name: t2('1 boss'), foes: [foe(3, 150)] },
];
