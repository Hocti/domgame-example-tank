// The score match: a versus match nobody is ever out of. A destroyed tank is back in
// `SCORE_RESPAWN_FRAMES`; a kill is a point; whoever leads alone wears the crown, and a crown
// knocked off its wearer is points for whoever picks it up (`rules.ts`'s `addScore`,
// `dropCrown`, `takeCrown`). The first to `ScoreRules.target` wins, or whoever leads when the
// time is up — level on points, the match goes on until somebody leads alone.
//
// There is no money in it: no coins, no shop, nothing to pay. What keeps the field worth driving
// over is `restock`: power-ups keep appearing on empty ground.
import { FPS, TUNE } from './constants';
import { ITEMS, Item, Weapon, weaponItem } from './items';
import { powerUp } from './mapgen';
import { ITEM_CHARS, type MapDef } from './maps';
import { frameDraw } from './random';
import { crownTheLeader, ev } from './rules';
import { Phase, Tile, type CrownState, type MatchConfig, type TanksConst, type TanksState } from './types';
import { cellCenter, isGround, tankOverlapsCell } from './world';

export function buildCrown(c: TanksConst): CrownState | null {
	return c.config.score ? { wearer: -1, cell: -1, left: 0 } : null;
}

/** Whether `item` is money, or only good for spending it. */
function isMoney(item: number): boolean {
	return (ITEMS[item]?.money ?? 0) > 0 || item === weaponItem(Weapon.money);
}

/** A map as a score match plays it: every coin and the money cannon taken out, every shop stall open floor. */
export function moneyless(map: MapDef): MapDef {
	const rows = map.rows.map((row) =>
		[...row].map((ch) => (ch === '$' || isMoney(ITEM_CHARS[ch] ?? Item.none) ? '.' : ch)).join('')
	);
	const cells = map.rows.join('');
	const items = map.items?.map((item, cell) => (cells[cell] === '$' || isMoney(item) ? Item.none : item));
	return { ...map, rows, stalls: [], ...(items ? { items } : {}) };
}

/** Every tank contributes its points to its team. */
export function teamScores(s: TanksState, config: MatchConfig): Map<number, number> {
	const totals = new Map<number, number>();
	s.tanks.forEach((tank, i) => {
		const team = config.players[i]!.team;
		totals.set(team, (totals.get(team) ?? 0) + tank.score);
	});
	return totals;
}

/** One frame of what only a score match has: the crown on the ground running out, new power-ups, the end. */
export function stepScore(s: TanksState, c: TanksConst): void {
	const crown = s.crown;
	const rules = c.config.score;
	if (!crown || !rules) return;
	if (crown.cell >= 0 && --crown.left <= 0) {
		if (s.item[crown.cell] === Item.crown) s.item[crown.cell] = Item.none;
		crown.cell = -1;
		crownTheLeader(s);
	}
	if (s.tick % Math.max(1, Math.round(TUNE.SCORE_RESTOCK_FRAMES)) === 0) restock(s, c);

	const totals = teamScores(s, c.config);
	const best = Math.max(...totals.values());
	const leaders = [...totals].filter(([, score]) => score === best);
	// Level on points — or nobody on the board yet — and it is not over, whatever the clock says.
	if (best === 0 || leaders.length !== 1) return;
	const limit = c.config.timeLimitSec * FPS;
	if (best < rules.target && !(limit > 0 && s.tick >= TUNE.READY_FRAMES + limit)) return;
	s.phase = Phase.ended;
	s.phaseTimer = TUNE.END_FRAMES;
	s.winner = leaders[0]![0];
}

/**
 * A power-up on one empty cell of dry open ground, unless `SCORE_RESTOCK_SHARE` of that ground
 * already holds something. Never under a tank: it would be picked up before it was seen.
 */
function restock(s: TanksState, c: TanksConst): void {
	const empty: number[] = [];
	let open = 0;
	let held = 0;
	for (let cell = 0; cell < s.tile.length; cell++) {
		const tile = s.tile[cell]!;
		if (!isGround(tile) || tile === Tile.water) continue;
		open++;
		if (s.item[cell] !== Item.none) held++;
		else if (!s.tanks.some((t) => t.alive && tankOverlapsCell(t, c, cell))) empty.push(cell);
	}
	if (!empty.length || held >= open * TUNE.SCORE_RESTOCK_SHARE) return;
	const [cell, item] = frameDraw(
		c.seed,
		s.tick,
		'restock',
		'power-up',
		(r) => [r.pick(empty), powerUp(r, false, false)] as const
	);
	s.item[cell] = item;
	const [x, y] = cellCenter(c, cell);
	ev(s, 'drop', x, y, item);
}
