// Dials for how the game feels. Anything marked **tuning** may be changed freely; FPS and the
// collision sizes are contracts the simulation and its tests rely on. Weapons and tyres are
// tuned in `items.ts`.
export const FPS = 60;

/** Half the side of a tank's collision box, in tiles. Under 0.5 so a tank fits a one-tile lane. */
export const TANK_HALF = 0.34;
export const TANK_HIT_R = 0.36;
export const SHELL_R = 0.09;
export const ROCK_R = 0.3;

// **tuning** — tank
export const BASE_HP = 100;
export const BASE_MP = 100;
export const BASE_REGEN = 0.2;
export const BASE_SP = 50;
/** How fast the turret swings on the turn buttons, in headings per frame. */
export const TURRET_SWING = 3;
export const CARRY_SLOWDOWN = 0.75;
/** How far a tank slides sideways per frame to line up with the lane it is steering into. */
export const LANE_ASSIST = 0.04;
/** A tank driving through another is slowed to this share of its speed. Neither is a wall. */
export const TANK_PUSH_SLOW = 0.4;
/** How far two overlapping tanks are eased apart each frame. */
export const TANK_SEPARATE = 0.012;

// **tuning** — pickups
export const SUPPLY_SP = 25;
export const HEART_HEAL = 35;
export const HP_UP = 10;
export const MP_UP = 10;
export const REGEN_UP = 0.04;
export const KILL_REWARD = 10;
export const DUPLICATE_REFUND = 3;
/** How long a stall stays empty after a sale. */
export const STALL_RESTOCK = 900;

// **tuning** — terrain. A basic cannon shell does 1 to a tree or a brick wall.
export const TREE_HP = 10;
export const BRICK_HP = 10;
export const ROCK_HP = 10;
export const TURRET_HP = 60;

// **tuning** — match flow
export const READY_FRAMES = 180;
export const END_FRAMES = 110;
export const OVERTIME_INTERVAL = 60;
export const OVERTIME_DAMAGE = 4;
/** How long a destroyed tank with lives left is gone before it rolls out of its corner. */
export const RESPAWN_FRAMES = 150;
/** Frames a respawned tank cannot be hurt. */
export const RESPAWN_SHIELD = 120;
/** Max HP lost for every life beyond the first: more tanks, each easier to destroy. */
export const LIFE_HP_CUT = 20;

// **tuning** — melee and thrown rock
export const MELEE_REACH = 0.8;
export const MELEE_RADIUS = 0.62;
export const ROCK_SPEED = 0.17;
export const ROCK_RANGE_FRAMES = 36;
export const ROCK_DAMAGE = 45;

// **tuning** — special terrain
export const BELT_SPEED = 0.03;
/** How much a stick push changes a tank's momentum per frame on ice. */
export const ICE_GRIP = 0.004;
/** A tank on ice never moves slower than this: it cannot stop. */
export const ICE_MIN_SPEED = 0.03;
export const MUD_SLOW = 0.35;
export const LAVA_IGNITE_FRAMES = 50;
export const BURN_FRAMES = 150;
export const BURN_DAMAGE = 0.15;
/** An electric strip's cycle: live for `ZAP_LIVE` frames out of every `ZAP_PERIOD`, flickering `ZAP_WARN` frames before. */
export const ZAP_PERIOD = 240;
export const ZAP_LIVE = 50;
export const ZAP_WARN = 45;
export const ZAP_DAMAGE = 0.7;

// **tuning** — turrets: they shoot at every tank alike
export const TURRET_RANGE = 7;
export const TURRET_RELOAD = 100;
export const TURRET_TRACK = 2;
export const TURRET_DAMAGE = 12;
export const TURRET_SHELL_SPEED = 0.2;
export const TURRET_REWARD = 20;

// **tuning** — the transport cart
export const CART_FARE = 10;
export const CART_SPEED = 0.3;
export const CART_DAMAGE = 30;
export const CART_REACH = 0.8;

// **tuning** — fused and lobbed things
export const BOMB_FUSE_FRAMES = 90;
export const MINE_ARM_FRAMES = 60;
export const MINE_TRIGGER = 0.55;
export const MINES_PER_TANK = 3;
export const MORTAR_FLIGHT = 40;
export const SHRAPNEL_DAMAGE = 4;
export const SHRAPNEL_SPEED = 0.2;
export const SHRAPNEL_LIFE = 14;
