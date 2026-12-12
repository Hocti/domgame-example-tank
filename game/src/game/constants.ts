// Dials for how the game feels. Anything marked **tuning** may be changed freely; FPS and the
// collision sizes are contracts the simulation and its tests rely on.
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
export const TURN_RATE = 3;
export const SPEED_TRACK = 0.055;
export const SPEED_TURBO = 0.078;
export const SPEED_FLOAT = 0.045;
export const CARRY_SLOWDOWN = 0.75;
/** How far a tank slides sideways per frame to line up with the lane it is steering into. */
export const LANE_ASSIST = 0.04;

// **tuning** — pickups
export const COIN_VALUE = 1;
export const GEM_VALUE = 10;
export const SUPPLY_SP = 25;
export const HEART_HEAL = 35;
export const HP_UP = 25;
export const MP_UP = 25;
export const REGEN_UP = 0.07;
export const KILL_REWARD = 10;
export const DUPLICATE_REFUND = 3;

// **tuning** — terrain
export const TREE_HP = 24;
export const BRICK_HP = 40;
export const ROCK_HP = 60;

// **tuning** — match flow
export const READY_FRAMES = 180;
export const END_FRAMES = 110;
export const OVERTIME_INTERVAL = 60;
export const OVERTIME_DAMAGE = 4;

// **tuning** — melee and thrown rock
export const MELEE_REACH = 0.8;
export const MELEE_RADIUS = 0.62;
export const ROCK_SPEED = 0.17;
export const ROCK_RANGE_FRAMES = 36;
export const ROCK_DAMAGE = 45;
export const BEAM_RANGE = 7;

// **tuning** — special terrain
export const BELT_SPEED = 0.03;
/** How much a stick push changes a tank's momentum per frame on ice. */
export const ICE_GRIP = 0.004;
/** A tank on ice never moves slower than this: it cannot stop. */
export const ICE_MIN_SPEED = 0.03;
export const LAVA_IGNITE_FRAMES = 50;
export const BURN_FRAMES = 150;
export const BURN_DAMAGE = 0.15;

// **tuning** — the transport cart
export const CART_FARE = 10;
export const CART_SPEED = 0.3;
export const CART_DAMAGE = 30;
export const CART_REACH = 0.8;

// **tuning** — bombs
export const BOMB_FUSE_FRAMES = 90;
export const BOMB_RADIUS = 1.6;
