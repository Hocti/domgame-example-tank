import { ControllerId, type Input, type InputGroup } from 'controlwrap';
import { DIRS } from './tables';
import { ANY_CONTROLLER, IDLE_INPUT, type PlayerSetup, type TankInput } from './types';

const AXIS_MAX = 4;
/** How far the aim stick must be pushed before it points the turret and fires. **tuning** */
const AIM_DEADZONE = 0.4;

/**
 * controlwrap's per-seat input → one `TankInput` per seat. Quantisation happens here and only
 * here: the simulation sees integers, which is what lets two machines agree on an input.
 * `touch` is the on-screen controls, already quantised; it drives the touch seat
 * (`ControllerId.VIRTUAL`) and a seat open to every controller.
 */
export function adaptInputs(
	ips: InputGroup,
	players: readonly PlayerSetup[],
	touch: TankInput = IDLE_INPUT
): TankInput[] {
	const sharedKeyboard = players.some((p) => !p.cpu && p.controllerIndex === ControllerId.KEYBOARD_2);
	return players.map((p) => {
		if (p.cpu) return IDLE_INPUT;
		if (p.controllerIndex === ControllerId.VIRTUAL) return touch;
		if (p.controllerIndex === ANY_CONTROLLER) {
			return merge([touch, ...Object.values(ips.player).map((ip) => adaptOne(ip, true))]);
		}
		const ip = ips.player[p.controllerIndex];
		if (!ip) return IDLE_INPUT;
		return adaptOne(ip, !(sharedKeyboard && p.controllerIndex === ControllerId.KEYBOARD_1));
	});
}

/** The controllers a seat listens to. */
export function seatControllers(ips: InputGroup, p: PlayerSetup): Input[] {
	if (p.cpu) return [];
	if (p.controllerIndex === ANY_CONTROLLER) return Object.values(ips.player);
	const ip = ips.player[p.controllerIndex];
	return ip ? [ip] : [];
}

function adaptOne(ip: Input, arrowAim: boolean): TankInput {
	const pressed = (name: string): number => (ip.button?.[name]?.press ? 1 : 0);
	let aim = -1;
	const stick = ip.analog_right;
	if (stick && stick.distance > AIM_DEADZONE) aim = headingOf(stick.x, stick.y);
	else if (arrowAim) {
		const ax = pressed('aimRight') - pressed('aimLeft');
		const ay = pressed('aimDown') - pressed('aimUp');
		if (ax !== 0 || ay !== 0) aim = headingOf(ax, ay);
	}
	return {
		mx: quantizeAxis(ip.mixedDpad?.x ?? 0, ip.analog?.x ?? 0),
		my: quantizeAxis(ip.mixedDpad?.y ?? 0, ip.analog?.y ?? 0),
		aim,
		turn: pressed('turnR') - pressed('turnL'),
		fire: aim >= 0 || pressed('fire') === 1,
		swap: pressed('swap') === 1,
		dash: pressed('dash') === 1,
		gear: pressed('gear') === 1,
		weaponPick: -1,
		tirePick: -1,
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
		if (out.turn === 0) out.turn = inp.turn;
		out.fire ||= inp.fire;
		out.swap ||= inp.swap;
		out.dash ||= inp.dash;
		out.gear ||= inp.gear;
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

function headingOf(x: number, y: number): number {
	const turns = Math.atan2(y, x) / (Math.PI * 2);
	return ((Math.round(turns * DIRS) % DIRS) + DIRS) % DIRS;
}

/** The louder of the d-pad and the stick, rounded to an integer −4..4. */
function quantizeAxis(dig: number, ana: number): number {
	const v = Math.abs(ana) > Math.abs(dig) ? ana : dig;
	return Math.max(-AXIS_MAX, Math.min(AXIS_MAX, Math.round(v * AXIS_MAX)));
}
