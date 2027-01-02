// Campaign equipment follows the seat across all stages, including replays.
import { campaignStages, stageKind } from '../game/stages';
import {
	TIRE_KEYS,
	WEAPONS,
	WEAPON_COUNT,
	WEAPON_KEYS,
	Weapon,
	isTool,
	isHeld,
	type TireKey,
	type WeaponKey,
} from '../game/items';
import { campaignConfig, type StageStart } from '../game/matchSetup';
import { maxHpOf, sellPrice, SHOP_UPGRADES } from '../game/shop';
import type { Kit, MatchConfig, TankState, TanksState, Ups } from '../game/types';
import { settings, type SavedKit, type SavedSeat } from './settings';

const NO_UPS: Ups = { hp: 0, mp: 0, regen: 0, atk: 0, armor: 0, cannon: 0 };

/** A player who has never cleared a stage: the starting kit (an empty special slot is the usual full rocket pod), full HP. */
export function freshSeat(): SavedSeat {
	return {
		money: 0,
		kit: { weapon: 'cannon', special: '', rounds: 0, tire: 'wheels' },
		hp: maxHpOf({ ...NO_UPS }),
		ups: { ...NO_UPS },
		upgradeVersion: 3,
	};
}

/** Count victories over boss stages, never individual bosses or repeated clears. */
export function chargeUnlocks(cleared = settings.get().campaign.cleared): number {
	return Math.min(
		3,
		campaignStages()
			.slice(0, cleared)
			.filter((level) => stageKind(level).bosses).length
	);
}

export function campaignComplete(): boolean {
	const count = campaignStages().length;
	return count > 0 && settings.get().campaign.cleared >= count;
}

/** Old saves have no timestamps. Use the furthest saved kit for each seat. */
export function stageSeats(_stage: number): SavedSeat[] {
	const seats: SavedSeat[] = [];
	for (const run of settings.get().campaign.runs) {
		run?.forEach((seat, k) => {
			seats[k] = structuredClone(seat);
		});
	}
	for (const seat of seats) {
		if (seat.kit.weapon === 'flame') {
			seat.kit.weapon = 'cannon';
			if (!seat.kit.special) {
				seat.kit.special = 'flame';
				seat.kit.rounds = WEAPONS[Weapon.flame]!.ammo;
			}
		}
		seat.ups.cannon = chargeUnlocks();
		if (seat.upgradeVersion === 3) continue;
		seat.ups = { ...NO_UPS, ...seat.ups };
		// Each old level gave twice as much as a new one, so keep the earned strength.
		if (seat.upgradeVersion !== 2) {
			for (const [, key] of SHOP_UPGRADES) seat.ups[key] *= 2;
		}
		seat.upgradeVersion = 3;
	}
	return seats;
}

/** The latest campaign balance across all seats. */
export function campaignCoins(): number {
	return stageSeats(0).reduce((sum, seat) => sum + seat.money, 0);
}

/** `stageSeats` as a match reads them. */
export function stageStarts(stage: number, count = 1): StageStart[] {
	const seats = stageSeats(stage);
	while (seats.length < count) seats.push(freshSeat());
	return seats.map((seat) => ({ money: seat.money, kit: kitOf(seat) }));
}

/** Snapshot the campaign settings once for every route, including shop and retry. */
export function campaignMatch(stage: number, seats: readonly number[], asBoss = false): MatchConfig {
	const { difficulty, campaign } = settings.get();
	return campaignConfig(stage, seats, stageStarts(stage, seats.length), difficulty, asBoss, campaign);
}

/** Keep absent co-op seats intact. Collapse legacy snapshots on the first write. */
export function saveStageSeats(stage: number, seats: readonly SavedSeat[]): void {
	const latest = stageSeats(stage);
	latest.splice(0, seats.length, ...structuredClone([...seats]));
	settings.set({ campaign: { runs: [latest] } });
}

export type SalvageSlot = 'weapon' | 'tire';

/** Basic equipment, special weapons, bombs and tools never enter the sale. */
export function salvageOptions(tank: TankState, slot: SalvageSlot) {
	const keys = slot === 'weapon' ? WEAPON_KEYS : TIRE_KEYS;
	const bits = slot === 'weapon' ? tank.weapons : tank.tires;
	const seat = freshSeat();
	return keys.flatMap((key, i) => {
		if (!i || !(bits & (1 << i)) || (slot === 'weapon' && !isHeld(i))) return [];
		seat.kit[slot] = key;
		return [{ index: i, price: sellPrice(seat, slot) }];
	});
}

/** Settle a category on the result copy only, leaving the confirmed simulation untouched. */
export function keepGear(tank: TankState, slot: SalvageSlot, index: number): void {
	const options = salvageOptions(tank, slot);
	if (!options.some((o) => o.index === index)) return;
	tank[slot] = index;
	for (const other of options) {
		if (other.index === index) continue;
		tank.money += other.price;
		if (slot === 'weapon') tank.weapons &= ~(1 << other.index);
		else tank.tires &= ~(1 << other.index);
	}
}

/**
 * Stage `stage` cleared: the next one opens, and starts each player with what they finished
 * with. Cleared as bosses, only the next stage opens: a boss has nothing to hand on.
 */
export function recordClear(stage: number, config: MatchConfig, state: TanksState): void {
	const { cleared } = settings.get().campaign;
	settings.set({ campaign: { cleared: Math.max(cleared, stage + 1) } });
	const humans = config.players.flatMap((p, i) => (p.cpu ? [] : [i]));
	if (humans.some((i) => config.players[i]!.boss)) return;
	saveStageSeats(
		stage + 1,
		humans.map((i) => savedSeat(state.tanks[i]!))
	);
}

/**
 * Stage `stage` lost (owner, 2026-12-14): its players start it again without the bomb and the unpurchased
 * tools they brought into it. The rest of what they brought stays.
 */
export function recordLoss(stage: number, sales?: readonly { before: TankState; after: TankState }[]): void {
	const seats = stageSeats(stage).slice(0, sales?.length);
	for (const [i, { before, after: tank }] of (sales ?? []).entries()) {
		const seat = (seats[i] ??= freshSeat());
		// Only the surplus sale changes the pre-match balance and kit on a defeat.
		seat.money += tank.money - before.money;
		if (tank.weapons !== before.weapons) seat.kit.weapon = WEAPON_KEYS[tank.weapon]!;
		if (tank.tires !== before.tires) seat.kit.tire = TIRE_KEYS[tank.tire]!;
	}
	for (const seat of seats) seat.kit = { ...seat.kit, bomb: '', melee: seat.kit.purchasedMelee ?? [] };
	saveStageSeats(stage, seats);
}

/**
 * The rocket pod is carried with whatever rounds it has left: the next stage adds `POD_STAGE_BONUS`
 * to them. Only attack upgrades persist from the field. Cannon charge comes from campaign progress.
 */
function savedSeat(t: TankState): SavedSeat {
	const special = t.special >= 0 && t.rounds > 0 ? WEAPON_KEYS[t.special]! : '';
	const purchasedMelee = WEAPON_KEYS.filter((_, w) => t.purchasedMelee & (1 << w));
	const melee: string[] = [];
	for (let w = 0; w < WEAPON_COUNT; w++) if (isTool(w) && t.weapons & (1 << w)) melee.push(WEAPON_KEYS[w]!);
	const ups: Ups = {
		hp: t.hpPerm,
		mp: t.mpPerm,
		regen: t.regenPerm,
		atk: t.atkLv,
		armor: t.armorPerm,
		cannon: chargeUnlocks(),
	};
	return {
		money: t.money,
		kit: {
			weapon: WEAPON_KEYS[t.weapon]!,
			special,
			rounds: special ? t.rounds : 0,
			tire: TIRE_KEYS[t.tire]!,
			bomb: t.bomb >= 0 ? WEAPON_KEYS[t.bomb]! : '',
			melee,
			purchasedMelee,
		},
		hp: Math.max(1, Math.min(maxHpOf(ups), Math.ceil(t.hp))),
		ups,
		upgradeVersion: 3,
	};
}

/** Gear this build no longer has is left out. */
function kitOf(seat: SavedSeat): Kit {
	const saved: SavedKit = seat.kit;
	return {
		weapon: WEAPON_KEYS.indexOf(saved.weapon as WeaponKey),
		special: saved.special ? WEAPON_KEYS.indexOf(saved.special as WeaponKey) : -1,
		rounds: saved.rounds,
		tire: TIRE_KEYS.indexOf(saved.tire as TireKey),
		bomb: saved.bomb ? WEAPON_KEYS.indexOf(saved.bomb as WeaponKey) : -1,
		purchasedMelee: (saved.purchasedMelee ?? []).map((key) => WEAPON_KEYS.indexOf(key as WeaponKey)),
		melee: (saved.melee ?? []).map((key) => WEAPON_KEYS.indexOf(key as WeaponKey)).filter((w) => w >= 0),
		hp: seat.hp,
		ups: { ...NO_UPS, ...seat.ups, cannon: chargeUnlocks() },
	};
}
