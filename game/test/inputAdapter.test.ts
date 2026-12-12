// @vitest-environment node
import { describe, it, expect } from 'vitest';
import type { InputGroup } from 'controlwrap';
import { adaptInputs } from '../src/game/inputAdapter';
import { ANY_CONTROLLER } from '../src/game/types';

const device = (x: number, buttons: string[] = []) => ({
	mixedDpad: { x, y: 0 },
	analog: { x: 0, y: 0 },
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

	it('lets any controller on the machine drive an any-controller seat', () => {
		const [seat] = adaptInputs(group({ 0: device(0), 100: device(-1, ['fire', 'dash']) }), [
			{ controllerIndex: ANY_CONTROLLER, cpu: 0, team: 0, color: 0 },
		]);
		expect(seat).toMatchObject({ mx: -4, fire: true, dash: true, gear: false });
	});
});
