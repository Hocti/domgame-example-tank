// What one campaign stage hands the next, per player (owner, 2026-12-13 / 2026-12-14): the coins,
// the gear that was on — the weapon in hand, the special weapon with its rounds, the tyres — the
// bomb slot and every blow weapon owned, the HP left, the permanent upgrades, the attack upgrades
// and the charger. The shop between two stages (`ShopScreen`) changes it; the next stage starts
// from it, every time it is played — except that a stage lost takes the bomb and unpurchased tools
// away (`recordLoss`).
import { TIRE_KEYS, WEAPONS, WEAPON_COUNT, WEAPON_KEYS, Weapon, isTool, type TireKey, type WeaponKey } from '../game/items';
import type { StageStart } from '../game/matchSetup';
import { maxHpOf, SHOP_UPGRADES } from '../game/shop';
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

/** What each player starts stage `stage` with, P1 first; empty before anything was recorded. */
export function stageSeats(stage: number): SavedSeat[] {
	const seats = stage > 0 ? structuredClone(settings.get().campaign.runs[stage] ?? []) : [];
	for (const seat of seats) {
		if (seat.kit.weapon === 'flame') {
			seat.kit.weapon = 'cannon';
			if (!seat.kit.special) {
				seat.kit.special = 'flame';
				seat.kit.rounds = WEAPONS[Weapon.flame]!.ammo;
			}
		}
		if (seat.upgradeVersion === 3) continue;
		seat.ups = { ...NO_UPS, ...seat.ups };
		// Each old level gave twice as much as a new one, so keep the earned strength.
		if (seat.upgradeVersion !== 2) {
			for (const [, key] of SHOP_UPGRADES) seat.ups[key] *= 2;
		}
		// The former single charger already unlocked the piercing shell.
		if (seat.ups.cannon) seat.ups.cannon = 2;
		seat.upgradeVersion = 3;
	}
	return seats;
}

/** The coins stage `stage` starts with, every player's together. */
export function stageCoins(stage: number): number {
	return stageSeats(stage).reduce((sum, seat) => sum + seat.money, 0);
}

/** `stageSeats` as a match reads them. */
export function stageStarts(stage: number): StageStart[] {
	return stageSeats(stage).map((seat) => ({ money: seat.money, kit: kitOf(seat) }));
}

/** Write what stage `stage` starts with — the shop does, after every sale. */
export function saveStageSeats(stage: number, seats: readonly SavedSeat[]): void {
	const runs = [...settings.get().campaign.runs];
	for (let k = 0; k <= stage; k++) runs[k] ??= null;
	runs[stage] = structuredClone([...seats]);
	settings.set({ campaign: { runs } });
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
export function recordLoss(stage: number): void {
	const seats = stageSeats(stage);
	if (!seats.length) return;
	for (const seat of seats) seat.kit = { ...seat.kit, bomb: '', melee: seat.kit.purchasedMelee ?? [] };
	saveStageSeats(stage, seats);
}

/**
 * The rocket pod is carried with whatever rounds it has left: the next stage adds `POD_STAGE_BONUS`
 * to them. Upgrades picked up on the field stay behind, but for attack and the charger.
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
		cannon: t.charger,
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
		ups: { ...NO_UPS, ...seat.ups },
	};
}
