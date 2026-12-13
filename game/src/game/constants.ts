// FPS and the collision sizes are contracts the simulation and its tests rely on. Every number
// that is a matter of balance is in `assets/tuning/objects.csv` and lands in `TUNE`
// (`tuning.ts`); weapons, tyres and items have their own files.
export const FPS = 60;

/** Half the side of a tank's collision box, in tiles. Under 0.5 so a tank fits a one-tile lane. */
export const TANK_HALF = 0.34;
export const TANK_HIT_R = 0.36;
export const SHELL_R = 0.09;
export const ROCK_R = 0.3;
/** The fastest a shell may fly: under a hit circle's diameter, so no step jumps a tank. */
export const MAX_SHELL_SPEED = 0.45;

/** Every key `objects.csv` must have, and may have. */
export const TUNE_KEYS = [
	'BASE_HP',
	'BASE_ARMOR',
	'ARMOR_REGEN',
	'ARMOR_REGEN_WAIT',
	'BASE_MP',
	'BASE_REGEN',
	'CARRY_SLOWDOWN',
	'LANE_ASSIST',
	'TANK_PUSH_SLOW',
	'TANK_SEPARATE',
	'RECOIL_DECAY',
	'HIT_STOP_FRAMES',
	'HIT_STOP_MIN',
	'KNOCK_PER_DAMAGE',
	'KNOCK_MAX',
	'DRIFT_KEEP',
	'LIFE_HP_CUT',
	'TREE_HP',
	'BRICK_HP',
	'ROCK_HP',
	'TURRET_HP',
	'KILL_REWARD',
	'DROP_COINS',
	'DROP_HEART_CHANCE',
	'DUPLICATE_REFUND',
	'STALL_RESTOCK',
	'READY_FRAMES',
	'END_FRAMES',
	'SOLO_TIME_LIMIT',
	'SHRINK_FRAMES',
	'SHRINK_WARN',
	'RESPAWN_FRAMES',
	'RESPAWN_SHIELD',
	'AUTO_AIM_RANGE',
	'MELEE_REACH',
	'MELEE_RADIUS',
	'ROCK_SPEED',
	'ROCK_RANGE_FRAMES',
	'ROCK_DAMAGE',
	'BELT_SPEED',
	'ICE_GRIP',
	'ICE_MIN_SPEED',
	'LAVA_IGNITE_FRAMES',
	'BURN_FRAMES',
	'BURN_DAMAGE',
	'ZAP_PERIOD',
	'ZAP_LIVE',
	'ZAP_WARN',
	'ZAP_DAMAGE',
	'TURRET_RANGE',
	'TURRET_RELOAD',
	'TURRET_TRACK',
	'TURRET_DAMAGE',
	'TURRET_SHELL_SPEED',
	'TURRET_REWARD',
	'CART_FARE',
	'CART_SPEED',
	'CART_DAMAGE',
	'CART_REACH',
	'BOMB_FUSE_FRAMES',
	'BOMBS_PER_TANK',
	'C4_PER_TANK',
	'MORTAR_FLIGHT',
	'SHRAPNEL_DAMAGE',
	'SHRAPNEL_SPEED',
	'SHRAPNEL_LIFE',
	'AURORA_DRAIN',
	'MONEY_SHOT_COST',
	'MONEY_DAMAGE_DIV',
	'LUNGE_SPEED',
	'LUNGE_FRAMES',
	'NITRO_FRAMES',
	'NITRO_BOOST',
	'HOP_CELLS',
	'HOP_FRAMES',
	'BOOST_SPEED',
	'CHARGE_SPEED',
	'CHARGE_FRAMES',
	'CHARGE_DAMAGE',
	'FOE1_ARMOR',
	'FOE1_POWER',
	'FOE1_REWARD',
	'FOE2_ARMOR',
	'FOE2_POWER',
	'FOE2_REWARD',
	'FOE3_ARMOR',
	'FOE3_POWER',
	'FOE3_REWARD',
] as const;
export type TuneKey = (typeof TUNE_KEYS)[number];

/**
 * The balance numbers of `objects.csv`. Read them where they are used, never into a module-level
 * copy: F5 replaces them while the game runs.
 */
export const TUNE = Object.fromEntries(TUNE_KEYS.map((k) => [k, 0])) as Record<TuneKey, number>;
