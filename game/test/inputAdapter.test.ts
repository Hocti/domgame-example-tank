// @vitest-environment node
import { describe, it, expect } from 'vitest';
import type { InputGroup } from 'controlwrap';
import { ControllerId } from 'controlwrap';
import { adaptInputs, padInUse } from '../src/game/inputAdapter';
import { SOLO_CONTROLLER } from '../src/game/types';

const device = (
	x: number,
	buttons: string[] = [],
	dpad: Partial<Record<'up' | 'down' | 'left' | 'right', boolean>> = {}
) => ({
	mixedDpad: { x, y: 0 },
	analog: { x, y: 0 },
	dpad: { up: false, down: false, left: false, right: false, ...dpad },
	button: Object.fromEntries(buttons.map((b) => [b, { press: true }])),
});

function group(player: Record<number, unknown>): InputGroup {
	return { player } as unknown as InputGroup;
}

describe('input adapter', () => {
	it('drives a seat from its own controller only', () => {
		const [seat] = adaptInputs(group({ 0: device(0), 100: device(1, ['fire']) }), [
			{ controllerIndex: 0, cpu: 0, team: 0, color: 0 },
		]);
		expect(seat).toMatchObject({ mx: 0, fire: false });
	});

	const solo = { controllerIndex: SOLO_CONTROLLER, cpu: 0, team: 0, color: 0 };

	it('lets keyboard 1 and every gamepad drive the solo seat', () => {
		const [seat] = adaptInputs(group({ 0: device(0, ['dash']), 100: device(-1, ['fire']) }), [solo]);
		expect(seat).toMatchObject({ mx: -4, fire: true, dash: true, gear: false });
	});

	it("keeps the other keyboard seats off the solo seat: their arrow keys are keyboard 1's aim keys", () => {
		const [seat] = adaptInputs(group({ 0: device(0, ['aimRight']), 1: device(1, ['fire']) }), [solo]);
		expect(seat).toMatchObject({ mx: 0, aim: 0, fire: false });
	});

	const keyboard1 = { controllerIndex: ControllerId.KEYBOARD_1, cpu: 0, team: 0, color: 0 };
	const aiming = (buttons: string[]) => group({ [ControllerId.KEYBOARD_1]: device(0, buttons) });

	it('aims with the arrow keys without firing', () => {
		const [seat] = adaptInputs(aiming(['aimRight']), [keyboard1]);
		expect(seat).toMatchObject({ aim: 0, fire: false, mx: 0, my: 0 });
	});

	it('gives the mouse to keyboard 1: the pointer aims, the left button fires, the right one is the special, the middle one the bomb', () => {
		const pad = { controllerIndex: 100, cpu: 0, team: 1, color: 1 };
		const [one, two] = adaptInputs(
			group({ [ControllerId.KEYBOARD_1]: device(0), 100: device(0) }),
			[keyboard1, pad],
			undefined,
			{ aim: 64, fire: true, special: true, bomb: true }
		);
		expect(one).toMatchObject({ aim: 64, fire: true, special: true, bomb: true });
		expect(two).toMatchObject({ aim: -1, fire: false, special: false, bomb: false });
	});

	it("turns the mouse wheel and side buttons into a step through the weapons or the tyres, on the mouse's seat", () => {
		for (const press of ['swap', 'swapBack', 'gear', 'gearBack'] as const) {
			const [seat] = adaptInputs(aiming([]), [keyboard1], undefined, {
				aim: -1,
				fire: false,
				special: false,
				bomb: false,
				press,
			});
			expect(seat![press]).toBe(true);
		}
	});

	it('lets an arrow key that is aiming outrank the mouse', () => {
		const [seat] = adaptInputs(aiming(['aimRight']), [keyboard1], undefined, {
			aim: 64,
			fire: false,
			special: false,
			bomb: false,
		});
		expect(seat!.aim).toBe(0);
	});

	it("steps through a pad's tyres and weapons on its d-pad, which never drives", () => {
		const pad = { controllerIndex: 100, cpu: 0, team: 0, color: 0 };
		const press = (dpad: Partial<Record<'up' | 'down' | 'left' | 'right', boolean>>) =>
			adaptInputs(group({ 100: { ...device(0, [], dpad), mixedDpad: { x: 1, y: 1 } } }), [pad])[0]!;
		expect(press({ up: true })).toMatchObject({ gear: true, gearBack: false, mx: 0, my: 0 });
		expect(press({ down: true })).toMatchObject({ gear: false, gearBack: true });
		expect(press({ right: true })).toMatchObject({ swap: true, swapBack: false });
		expect(press({ left: true })).toMatchObject({ swap: false, swapBack: true });
		const [keys] = adaptInputs(group({ 0: device(-1, ['swapBack']) }), [
			{ controllerIndex: 0, cpu: 0, team: 0, color: 0 },
		]);
		expect(keys).toMatchObject({ mx: -4, swapBack: true, swap: false });
	});

	it('knows a pad in use from a keyboard in use', () => {
		expect(padInUse(group({ [ControllerId.KEYBOARD_1]: device(1) }))).toBe(false);
		expect(padInUse(group({ 100: device(0) }))).toBe(false);
		expect(padInUse(group({ 100: device(1) }))).toBe(true);
	});
});
