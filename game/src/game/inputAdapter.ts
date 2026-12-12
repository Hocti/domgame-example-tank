import { ControllerId, type InputGroup } from 'controlwrap';
import { DIRS } from './tables';
import { IDLE_INPUT, type PlayerSetup, type TankInput } from './types';

const AXIS_MAX = 4;
/** How far the aim stick must be pushed before it points the turret and fires. **tuning** */
const AIM_DEADZONE = 0.4;

/**
 * controlwrap's per-seat input → one `TankInput` per seat. Quantisation happens here and only
 * here: the simulation sees integers, which is what lets two machines agree on an input.
 */
export function adaptInputs(ips: InputGroup, players: readonly PlayerSetup[]): TankInput[] {
	const sharedKeyboard = players.some((p) => !p.cpu && p.controllerIndex === ControllerId.KEYBOARD_2);
	return players.map((p) => {
		const ip = p.cpu ? undefined : ips.player[p.controllerIndex];
		if (!ip) return IDLE_INPUT;
		const pressed = (name: string): number => (ip.button?.[name]?.press ? 1 : 0);

		let aim = -1;
		const stick = ip.analog_right;
		if (stick && stick.distance > AIM_DEADZONE) aim = headingOf(stick.x, stick.y);
		else if (!(sharedKeyboard && p.controllerIndex === ControllerId.KEYBOARD_1)) {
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
		};
	});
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
