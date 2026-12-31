// How a map cell is drawn outside a match — the versus preview, the level editor — from the
// character it has in the map's text (see the legend in `game/maps.ts`).
import { t2 } from '../i18n';

export const CELL_COLORS: Record<string, string> = {
	'.': '#58994f',
	T: '#2f7d3a',
	B: '#b5562f',
	R: '#8d949c',
	'~': '#3a8ce0',
	'#': '#434a55',
	'@': '#c92a2a',
	$: '#e8d9a8',
	I: '#d6f3ff',
	L: '#e8590c',
	'%': '#6d4c2f',
	'=': '#d4b82a',
	'^': '#545a66',
	'>': '#545a66',
	v: '#545a66',
	'<': '#545a66',
	'+': '#7a5a36',
	X: '#cdb892',
	O: '#7048e8',
	E: '#a8323e',
};

/** What stands in the cell, as an icon of `assets/icons/`; ground types have none and are told apart by colour. */
export const CELL_ICONS: Record<string, string> = {
	T: 'o-tree',
	B: 'o-brick',
	R: 'o-rock',
	'#': 'o-steel',
	'@': 'o-turret',
	$: 'o-shop',
	'=': 'o-zap',
	'^': 'ui-up',
	'>': 'ui-right',
	v: 'ui-down',
	'<': 'ui-left',
	O: 'o-teleport',
	E: 'ui-enemy',
	X: 'o-station',
};

export const CELL_NAMES: Record<string, string> = {
	'.': t2('Floor'),
	T: t2('Tree'),
	B: t2('Brick wall'),
	R: t2('Rock'),
	'#': t2('Steel'),
	'~': t2('Water'),
	'%': t2('Mud'),
	I: t2('Ice'),
	L: t2('Lava'),
	'=': t2('Electric strip'),
	'^': t2('Conveyor, up'),
	'>': t2('Conveyor, right'),
	v: t2('Conveyor, down'),
	'<': t2('Conveyor, left'),
	'@': t2('Turret'),
	O: t2('Teleporter (leads to the next pad in placement order)'),
	$: t2('Shop stall (lay an item on it to sell)'),
	E: t2('Campaign enemy (place or edit)'),
	'+': t2('Rail (a line runs station to station)'),
	X: t2('Station (one at each end of a rail line)'),
};

/** Which seat starts on spawn corner `1`–`4`: seats take the corners in the order 1, 4, 2, 3. */
export const SPAWN_SEAT = [0, 2, 3, 1];
