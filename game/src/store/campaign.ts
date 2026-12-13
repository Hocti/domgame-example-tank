// What one campaign stage hands the next: the coins it was cleared with, and the gear that was on
// — the weapon in hand, the special weapon, the tyres (owner, 2026-12-13). Nothing else carries.
import { STARTING_SPECIAL, TIRE_KEYS, WEAPON_KEYS, type TireKey, type WeaponKey } from '../game/items';
import type { StageStart } from '../game/matchSetup';
import type { Kit, TankState } from '../game/types';
import { settings, type SavedKit } from './settings';

/** The coins a campaign stage starts with: the most the stage before it was cleared with. */
export function stageCoins(stage: number): number {
	return stage > 0 ? (settings.get().campaign.carry[stage - 1] ?? 0) : 0;
}

/** Everything stage `stage` starts with. */
export function stageStart(stage: number): StageStart {
	const saved = stage > 0 ? settings.get().campaign.kits[stage - 1] : undefined;
	const kit = saved ? kitOf(saved) : undefined;
	return { money: stageCoins(stage), ...(kit ? { kit } : {}) };
}

/**
 * Stage `stage` cleared by `tank`: the best coins kept, and the gear it finished with on, for the
 * next stage. Cleared as a boss (no `tank`), only the next stage opens: a boss has nothing to hand on.
 */
export function recordClear(stage: number, tank?: TankState): void {
	const { cleared, carry, kits } = settings.get().campaign;
	const coins = [...carry];
	const gear = [...kits];
	for (let k = 0; k <= stage; k++) {
		coins[k] ??= 0;
		gear[k] ??= null;
	}
	if (tank) {
		coins[stage] = Math.max(coins[stage]!, tank.money);
		gear[stage] = savedKit(tank);
	}
	settings.set({ campaign: { cleared: Math.max(cleared, stage + 1), carry: coins, kits: gear } });
}

/** The rocket pod every life starts with is not carried: the next stage hands out a full one anyway. */
function savedKit(t: TankState): SavedKit {
	const special = t.special >= 0 && t.special !== STARTING_SPECIAL && t.rounds > 0 ? WEAPON_KEYS[t.special]! : '';
	return {
		weapon: WEAPON_KEYS[t.weapon]!,
		special,
		rounds: special ? Math.ceil(t.rounds) : 0,
		tire: TIRE_KEYS[t.tire]!,
	};
}

/** Gear this build no longer has is left out. */
function kitOf(saved: SavedKit): Kit {
	return {
		weapon: WEAPON_KEYS.indexOf(saved.weapon as WeaponKey),
		special: saved.special ? WEAPON_KEYS.indexOf(saved.special as WeaponKey) : -1,
		rounds: saved.rounds,
		tire: TIRE_KEYS.indexOf(saved.tire as TireKey),
	};
}
