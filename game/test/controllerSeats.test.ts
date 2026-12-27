import { it, expect } from 'vitest';
import { ControllerId as D, type InputGroup } from 'controlwrap';
import { SOLO_CONTROLLER } from '../src/game/types';
import { missingSeats, claimingController, rebindSeat, replaySeats } from '../src/screens/controllerSeats';
const players = [D.GAMEPAD_1, D.KEYBOARD_1, -1, -1, SOLO_CONTROLLER, D.VIRTUAL].map((controllerIndex, i) => ({
	controllerIndex,
	name: 'P' + i,
	cpu: i === 3 ? 1 : 0,
	team: i,
	color: i,
}));
const available = [D.KEYBOARD_1, D.KEYBOARD_3, D.GAMEPAD_2];
it('finds disconnected pads and recovers when the original device returns', () => {
	expect(missingSeats(players, available)).toEqual([0]);
	expect(missingSeats(players, [...available, D.GAMEPAD_1])).toEqual([]);
});
it('keeps the match identity and supports gamepad and keyboard replacement', () => {
	for (const target of [D.GAMEPAD_2, D.KEYBOARD_3]) {
		const result = rebindSeat(players, 0, target, available)!;
		expect(result[0]).toEqual({ ...players[0], controllerIndex: target });
		expect(result.slice(1)).toEqual(players.slice(1));
		expect(missingSeats(result, available)).toEqual([]);
	}
	expect(players[0]!.controllerIndex).toBe(D.GAMEPAD_1);
});
it('rejects occupied, stale, virtual and remote assignments', () => {
	for (const seat of [2, 3, 4, 5, 6]) expect(rebindSeat(players, seat, D.GAMEPAD_2, available)).toBeUndefined();
	for (const target of [D.KEYBOARD_1, D.KEYBOARD_4, D.VIRTUAL])
		expect(rebindSeat(players, 0, target, available)).toBeUndefined();
});
it('only accepts a free local controller pressing confirm or fire', () => {
	const press = (controller: number, fire: boolean) =>
		({
			player: {
				[controller]: { ui_tap: fire ? [] : ['confirm'], button: { fire: { press: fire, just: fire } } },
			},
		}) as unknown as InputGroup;
	expect(claimingController(press(D.KEYBOARD_1, true), players)).toBeUndefined();
	expect(claimingController(press(D.KEYBOARD_3, true), players)).toBe(D.KEYBOARD_3);
	expect(claimingController(press(D.GAMEPAD_2, false), players)).toBe(D.GAMEPAD_2);
});

it('carries local assignments through a direct replay without taking a remote seat', () => {
	const changed = rebindSeat(players, 0, D.KEYBOARD_3, available)!;
	expect(replaySeats(players, changed)).toEqual(changed);
	const remote = players.with(0, { ...players[0]!, controllerIndex: -1 });
	expect(replaySeats(remote, changed)).toEqual(remote);
});
