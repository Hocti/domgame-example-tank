// Maps are text. One character per cell:
//
//   .  floor            T  tree           B  brick wall      R  rock
//   ~  water            #  steel pillar   S  shop building   $  shop stall (see `stalls`)
//   I  ice              L  lava           ^ > v <  conveyor  O  teleporter (pairs, in reading order)
//   +  rail             X  station — a rail line is one unbroken run of `+` between two `X`
//   ?  tree, brick or floor — decided by the match seed
//   1-4  spawn corners  and a lowercase letter is an item lying on the ground (ITEM_CHARS).
//
// **No cell starts empty.** Whatever open ground a map leaves bare — water, ice and lava
// included — `buildState` fills from the seed, and every block hides something.
//
// Rocks and water are never random: they are the only obstacles a starting tank cannot shoot
// through, so every map keeps a route between all four spawns that crosses neither.
import { t2 } from '../i18n';
import { Item } from './items';

export type MapDef = {
	id: string;
	name: string;
	rows: readonly string[];
	/** What each `$` sells, in reading order. */
	stalls: readonly number[];
	w: number;
	h: number;
};

export const ITEM_CHARS: Record<string, number> = {
	c: Item.coin,
	g: Item.gem,
	h: Item.heart,
	e: Item.battery,
	r: Item.regenUp,
	p: Item.mpUp,
	x: Item.triple,
	u: Item.burst,
	l: Item.beam,
	a: Item.axe,
	m: Item.hammer,
	d: Item.drill,
	k: Item.claw,
	f: Item.float,
	t: Item.turbo,
	y: Item.heavy,
	b: Item.bomb,
	s: Item.supply,
};

function def(id: string, name: string, stalls: readonly number[], rows: readonly string[]): MapDef {
	return { id, name, rows, stalls, w: rows[0]!.length, h: rows.length };
}

export const MAPS: readonly MapDef[] = [
	def(
		'field',
		t2('Training Field'),
		[],
		[
			'1..?T?T?..2',
			'.#T#?#?#T#.',
			'.T?c?T?c?T.',
			'?#?#T#T#?#?',
			'T?T?.h.?T?T',
			'?#?c.#.c?#?',
			'T?T?.h.?T?T',
			'?#?#T#T#?#?',
			'.T?c?T?c?T.',
			'.#T#?#?#T#.',
			'3..?T?T?..4',
		]
	),
	def(
		'brickyard',
		t2('Brickyard'),
		[Item.hpUp],
		[
			'1..B?B?B?B..2',
			'.#B#?#B#?#B#.',
			'.B?B?BcB?B?B.',
			'B#?#B#m#B#?#B',
			'?B?R?B?B?R?B?',
			'B#B#?#h#?#B#B',
			'?BmB?h$h?BmB?',
			'B#B#?#h#?#B#B',
			'?B?R?B?B?R?B?',
			'B#?#B#m#B#?#B',
			'.B?B?BcB?B?B.',
			'.#B#?#B#?#B#.',
			'3..B?B?B?B..4',
		]
	),
	def(
		'river',
		t2('River Crossing'),
		[Item.triple, Item.hpUp, Item.hpUp, Item.triple],
		[
			'1..?T?T~T?T?..2',
			'.#?#?#?~?#?#?#.',
			'.?T?B?f~f?B?T?.',
			'?#?#?#?~?#?#?#?',
			'T?B?R?T~T?R?B?T',
			'?#?#$#?~?#$#?#?',
			'B?c?..B.B..?c?B',
			'?#?#$#?~?#$#?#?',
			'T?B?R?T~T?R?B?T',
			'?#?#?#?~?#?#?#?',
			'.?T?B?f~f?B?T?.',
			'.#?#?#?~?#?#?#.',
			'3..?T?T~T?T?..4',
		]
	),
	def(
		'ironworks',
		t2('Ironworks'),
		[Item.heavy, Item.bomb, Item.hpUp, Item.supply],
		[
			'1..?B?>>>>>?B?..2',
			'.#?#?#?#O#?#?#?#.',
			'.?T?IIIII?LLL?T?.',
			'?#?#IIIII#LLL#?#?',
			'T?B?IIIII?LLL?B?T',
			'?#$#?#?#?#?#?#$#?',
			'X+++++++++++++++X',
			'?#$#?#?#?#?#?#$#?',
			'T?B?LLL?IIIII?B?T',
			'?#?#LLL#IIIII#?#?',
			'.?T?LLL?IIIII?T?.',
			'.#?#?#?#O#?#?#?#.',
			'3..?B?<<<<<?B?..4',
		]
	),
	def(
		'crossroads',
		t2('Crossroads'),
		[
			Item.hpUp,
			Item.triple,
			Item.axe,
			Item.burst,
			Item.float,
			Item.hammer,
			Item.drill,
			Item.turbo,
			Item.mpUp,
			Item.claw,
			Item.regenUp,
			Item.beam,
		],
		[
			'1..?T?B?~?B?T?..2',
			'.#?#?#?#~#?#?#?#.',
			'.?T?B?R?~?R?B?T?.',
			'?#?#?#?#~#?#?#?#?',
			'T?B???.?~?.???B?T',
			'?#?#?.BBTBB.?#?#?',
			'B?R?.B..$..B.?R?B',
			'?#?#?B.$$$.B?#?#?',
			'~~~~~T$$S$$T~~~~~',
			'?#?#?B.$$$.B?#?#?',
			'B?R?.B..$..B.?R?B',
			'?#?#?.BBTBB.?#?#?',
			'T?B???.?~?.???B?T',
			'?#?#?#?#~#?#?#?#?',
			'.?T?B?R?~?R?B?T?.',
			'.#?#?#?#~#?#?#?#.',
			'3..?T?B?~?B?T?..4',
		]
	),
];

export function getMap(id: string): MapDef {
	const map = MAPS.find((m) => m.id === id);
	if (!map) throw new Error(`unknown map "${id}"`);
	return map;
}

export type Stage = { mapId: string; cpus: readonly number[]; timeLimitSec: number };

/** The campaign: beat every CPU on a map to unlock the next. `cpus` are CPU levels (1..3). */
export const STAGES: readonly Stage[] = [
	{ mapId: 'field', cpus: [1], timeLimitSec: 0 },
	{ mapId: 'brickyard', cpus: [1, 1], timeLimitSec: 0 },
	{ mapId: 'river', cpus: [2, 2], timeLimitSec: 0 },
	{ mapId: 'ironworks', cpus: [2, 2], timeLimitSec: 0 },
	{ mapId: 'crossroads', cpus: [2, 2, 3], timeLimitSec: 0 },
];
