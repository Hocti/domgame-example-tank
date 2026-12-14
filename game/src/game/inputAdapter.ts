import { ControllerId, type Input, type InputGroup } from 'controlwrap';
import { DIRS } from './tables';
import { SOLO_CONTROLLER, IDLE_INPUT, type PlayerSetup, type TankInput } from './types';

const AXIS_MAX = 4;
/** How far the aim stick must be pushed before it points the turret. **tuning** */
const AIM_DEADZONE = 0.4;

/** What the mouse asks of the seat it drives: where the turret points, its three buttons, and a step of the wheel or a side button. */
export type MouseAim = {
	aim: number;
	fire: boolean;
	special: boolean;
	bomb: boolean;
	press?: 'swap' | 'swapBack' | 'gear' | 'gearBack';
};

/**
 * controlwrap's per-seat input → one `TankInput` per seat. Quantisation happens here and only
 * here: the simulation sees integers, which is what lets two machines agree on an input.
 * `touch` is the on-screen controls, already quantised; it drives the touch seat
 * (`ControllerId.VIRTUAL`) and the solo seat. `mouse` is this frame's reading
 * of the mouse, for the seat `mouseSeat` names; a stick or an arrow key that is aiming outranks it.
 * `auto` and `keep` are this machine's settings — auto-aim, and not putting on gear picked up —
 * carried by every human seat it plays.
 */
export function adaptInputs(
	ips: InputGroup,
	players: readonly PlayerSetup[],
	touch: TankInput = IDLE_INPUT,
	mouse?: MouseAim,
	auto = false,
	keep = false
): TankInput[] {
	// The arrow keys are keyboard 1's aim keys only while no other keyboard seat is playing on them.
	const sharedKeyboard = players.some(
		(p) => !p.cpu && ControllerId.isKeyboard(p.controllerIndex) && p.controllerIndex !== ControllerId.KEYBOARD_1
	);
	const pointed = mouse ? mouseSeat(players) : -1;
	return players.map((p, i) => {
		const seat = adaptSeat(ips, p, touch, sharedKeyboard);
		const inp = (auto || keep) && !p.cpu ? { ...seat, auto, keep } : seat;
		if (i !== pointed) return inp;
		const out = {
			...inp,
			aim: inp.aim >= 0 ? inp.aim : mouse!.aim,
			fire: inp.fire || mouse!.fire,
			special: inp.special || mouse!.special,
			bomb: inp.bomb || mouse!.bomb,
		};
		if (mouse!.press) out[mouse!.press] = true;
		return out;
	});
}

function adaptSeat(ips: InputGroup, p: PlayerSetup, touch: TankInput, sharedKeyboard: boolean): TankInput {
	if (p.cpu) return IDLE_INPUT;
	if (p.controllerIndex === ControllerId.VIRTUAL) return touch;
	if (p.controllerIndex === SOLO_CONTROLLER)
		return merge([touch, ...Object.entries(soloControllerMap(ips)).map(([k, ip]) => adaptOne(ip, true, isPad(k)))]);
	const ip = ips.player[p.controllerIndex];
	if (!ip) return IDLE_INPUT;
	return adaptOne(
		ip,
		!(sharedKeyboard && p.controllerIndex === ControllerId.KEYBOARD_1),
		ControllerId.isGamepad(p.controllerIndex)
	);
}

const isPad = (index: string): boolean => ControllerId.isGamepad(Number(index));

/** Keyboard 1 and every gamepad, by controller index: the controllers of the solo seat. */
function soloControllerMap(ips: InputGroup): Record<string, Input> {
	return Object.fromEntries(
		Object.entries(ips.player).filter(([index]) => Number(index) === ControllerId.KEYBOARD_1 || isPad(index))
	);
}

function soloControllers(ips: InputGroup): Input[] {
	return Object.values(soloControllerMap(ips));
}

/** The seat the mouse aims for: keyboard 1's, or the solo seat. −1 when there is none. */
export function mouseSeat(players: readonly PlayerSetup[]): number {
	return players.findIndex(
		(p) => !p.cpu && (p.controllerIndex === ControllerId.KEYBOARD_1 || p.controllerIndex === SOLO_CONTROLLER)
	);
}

/** Whether any gamepad is being played right now: a stick pushed or a play button down. */
export function padInUse(ips: InputGroup): boolean {
	return Object.entries(ips.player).some(([index, ip]) => {
		if (!ControllerId.isGamepad(Number(index))) return false;
		const inp = adaptOne(ip, false, true);
		return inp.mx !== 0 || inp.my !== 0 || inp.aim >= 0 || inp.fire || inp.special || inp.bomb || inp.dash;
	});
}

/** The controllers a seat listens to. */
export function seatControllers(ips: InputGroup, p: PlayerSetup): Input[] {
	if (p.cpu) return [];
	if (p.controllerIndex === SOLO_CONTROLLER) return soloControllers(ips);
	const ip = ips.player[p.controllerIndex];
	return ip ? [ip] : [];
}

/**
 * A gamepad's d-pad does not drive: up and down step through the tyres, right and left through the
 * weapons, down and left being the step back (owner, 2026-12-14). controlwrap will not bind the
 * d-pad to an action, so it is read here.
 */
function adaptOne(ip: Input, arrowAim: boolean, pad = false): TankInput {
	const pressed = (name: string): number => (ip.button?.[name]?.press ? 1 : 0);
	let aim = -1;
	const stick = ip.analog_right;
	if (stick && stick.distance > AIM_DEADZONE) aim = headingOf(stick.x, stick.y);
	else if (arrowAim) {
		const ax = pressed('aimRight') - pressed('aimLeft');
		const ay = pressed('aimDown') - pressed('aimUp');
		if (ax !== 0 || ay !== 0) aim = headingOf(ax, ay);
	}
	const dpad = pad ? ip.dpad : undefined;
	return {
		mx: quantizeAxis(pad ? 0 : (ip.mixedDpad?.x ?? 0), ip.analog?.x ?? 0),
		my: quantizeAxis(pad ? 0 : (ip.mixedDpad?.y ?? 0), ip.analog?.y ?? 0),
		aim,
		fire: pressed('fire') === 1,
		special: pressed('special') === 1,
		bomb: pressed('bomb') === 1,
		auto: false,
		keep: false,
		swap: pressed('swap') === 1 || !!dpad?.right,
		swapBack: pressed('swapBack') === 1 || !!dpad?.left,
		dash: pressed('dash') === 1,
		gear: pressed('gear') === 1 || !!dpad?.up,
		gearBack: pressed('gearBack') === 1 || !!dpad?.down,
		weaponPick: -1,
		tirePick: -1,
		dev: -1,
	};
}

/** Several controllers driving one tank: the strongest stick wins, and any button pressed is pressed. */
function merge(all: readonly TankInput[]): TankInput {
	const out = { ...IDLE_INPUT };
	let strongest = 0;
	for (const inp of all) {
		const push = inp.mx * inp.mx + inp.my * inp.my;
		if (push > strongest) {
			strongest = push;
			out.mx = inp.mx;
			out.my = inp.my;
		}
		if (out.aim < 0) out.aim = inp.aim;
		out.fire ||= inp.fire;
		out.special ||= inp.special;
		out.bomb ||= inp.bomb;
		out.swap ||= inp.swap;
		out.swapBack ||= inp.swapBack;
		out.dash ||= inp.dash;
		out.gear ||= inp.gear;
		out.gearBack ||= inp.gearBack;
		if (out.weaponPick < 0) out.weaponPick = inp.weaponPick;
		if (out.tirePick < 0) out.tirePick = inp.tirePick;
	}
	return out;
}

/** A stick at (x, y), each −1..1, as the integer move axes a `TankInput` carries. */
export function stickAxes(x: number, y: number): { mx: number; my: number } {
	return { mx: quantizeAxis(0, x), my: quantizeAxis(0, y) };
}

/** An aim stick at (x, y): a heading once it is pushed past the dead zone, else −1. */
export function aimHeading(x: number, y: number): number {
	return Math.hypot(x, y) > AIM_DEADZONE ? headingOf(x, y) : -1;
}

/** The heading of (x, y). Not for the simulation: it rounds through `atan2`. */
export function headingOf(x: number, y: number): number {
	const turns = Math.atan2(y, x) / (Math.PI * 2);
	return ((Math.round(turns * DIRS) % DIRS) + DIRS) % DIRS;
}

/** The louder of the d-pad and the stick, rounded to an integer −4..4. */
function quantizeAxis(dig: number, ana: number): number {
	const v = Math.abs(ana) > Math.abs(dig) ? ana : dig;
	return Math.max(-AXIS_MAX, Math.min(AXIS_MAX, Math.round(v * AXIS_MAX)));
}
