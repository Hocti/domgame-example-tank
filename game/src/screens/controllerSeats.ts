import { ControllerId, YES, type InputGroup } from 'controlwrap';
import type { PlayerSetup } from '../game/types';

export function remappable(p: PlayerSetup): boolean {
	return !p.cpu && (ControllerId.isKeyboard(p.controllerIndex) || ControllerId.isGamepad(p.controllerIndex));
}

export function missingSeats(players: readonly PlayerSetup[], available: readonly number[]): number[] {
	return players.flatMap((p, i) => (remappable(p) && !available.includes(p.controllerIndex) ? [i] : []));
}

/** Rebind a local input source only. Never swap the simulation's players, colors, names or peer owners. */
export function rebindSeat(
	players: readonly PlayerSetup[],
	seat: number,
	target: number,
	available: readonly number[]
) {
	const p = players[seat];
	if (!p || !remappable(p) || !available.includes(target) || players.some((q) => q.controllerIndex === target))
		return;
	if (!ControllerId.isGamepad(target) && !ControllerId.isKeyboard(target)) return;
	return players.with(seat, { ...p, controllerIndex: target });
}

export function claimingController(ips: InputGroup, players: readonly PlayerSetup[]): number | undefined {
	for (const [key, ip] of Object.entries(ips.player)) {
		const index = Number(key);
		if (players.some((p) => p.controllerIndex === index)) continue;
		if (!ControllerId.isGamepad(index) && !ControllerId.isKeyboard(index)) continue;
		const fire = ip.button?.fire;
		if (fire?.tap || (fire?.press && fire.just) || YES(ip)) return index;
	}
	return undefined;
}

/** A direct rematch bypasses the join screen. Only carry over the same machine's same seats. */
export function replaySeats(players: readonly PlayerSetup[], previous: readonly PlayerSetup[]) {
	const result = players.map((p, i) => {
		const old = previous[i];
		return old && remappable(old) && remappable(p) && p.name === old.name
			? { ...p, controllerIndex: old.controllerIndex }
			: p;
	});
	const devices = result.filter(remappable).map((p) => p.controllerIndex);
	return devices.length === new Set(devices).size ? result : [...players];
}
