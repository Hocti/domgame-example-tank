import { describe, expect, it } from 'vitest';
import { tankInputCodec, tanksMatchGame, TanksSim } from '../src/game/matchGame';
import { TIRE_COUNT, WEAPON_COUNT } from '../src/game/items';
import { DEV_BITS, IDLE_INPUT, type MatchConfig, type TankInput } from '../src/game/types';

const CONFIG: MatchConfig = {
	mapId: 'river',
	players: [
		{ controllerIndex: 0, cpu: 0, team: 0, color: 0 },
		{ controllerIndex: -1, cpu: 2, team: 1, color: 1 },
	],
	timeLimitSec: 0,
	seed: 'codec',
};

function roundTrip(input: TankInput): TankInput | undefined {
	const bytes = new Uint8Array(tankInputCodec.bytes + 2);
	tankInputCodec.encode(input, bytes, 1);
	return tankInputCodec.decode(bytes, 1);
}

describe('the tank input on the wire', () => {
	it('survives the trip at every edge of its ranges', () => {
		const edges: TankInput[] = [
			IDLE_INPUT,
			{ ...IDLE_INPUT, mx: -4, my: 4, aim: 0, fire: true },
			{
				...IDLE_INPUT,
				mx: 4,
				my: -4,
				aim: 255,
				special: true,
				auto: true,
				keep: true,
				swap: true,
				dash: true,
				gear: true,
			},
			{ ...IDLE_INPUT, weaponPick: 0, tirePick: 0 },
			{ ...IDLE_INPUT, weaponPick: WEAPON_COUNT - 1, tirePick: TIRE_COUNT - 1 },
			{ ...IDLE_INPUT, bomb: true },
			{ ...IDLE_INPUT, weaponPick: WEAPON_COUNT - 1, bomb: true },
			{ ...IDLE_INPUT, dev: 0 },
			{ ...IDLE_INPUT, dev: DEV_BITS },
		];
		for (const input of edges) expect(roundTrip(input)).toEqual(input);
	});

	it('refuses bytes no input encodes to', () => {
		const good = new Uint8Array(tankInputCodec.bytes);
		tankInputCodec.encode(IDLE_INPUT, good, 0);
		const bad = (at: number, value: number): TankInput | undefined => {
			const bytes = good.slice();
			bytes[at] = value;
			return tankInputCodec.decode(bytes, 0);
		};
		expect(bad(0, 9)).toBeUndefined();
		expect(bad(0, 9 << 4)).toBeUndefined();
		expect(bad(3, WEAPON_COUNT + 1)).toBeUndefined();
		expect(bad(3, 64)).toBeUndefined();
		expect(bad(4, TIRE_COUNT + 1)).toBeUndefined();
		expect(bad(5, DEV_BITS + 2)).toBeUndefined();
	});
});

describe('the match config on arrival', () => {
	it('accepts a real config after a trip through JSON, and refuses a broken one', () => {
		const wire = JSON.parse(JSON.stringify(CONFIG));
		expect(tanksMatchGame.configCodec.decode(wire)).toEqual(CONFIG);
		expect(tanksMatchGame.configCodec.decode({ ...wire, seed: undefined })).toBeUndefined();
		expect(tanksMatchGame.configCodec.decode({ ...wire, players: [] })).toBeUndefined();
		expect(tanksMatchGame.configCodec.decode({ ...wire, players: [{ cpu: 'x' }] })).toBeUndefined();
		expect(tanksMatchGame.configCodec.decode({ ...wire, level: { rows: 3 } })).toBeUndefined();
	});
});

describe('the simulation as the match layer holds it', () => {
	it('leaves every state it handed out as it was, and names its own frame', () => {
		const sim = new TanksSim(CONFIG);
		const before = sim.fullState;
		const copy = structuredClone(before);
		const after = sim.processFrame([IDLE_INPUT, IDLE_INPUT]);
		expect(before).toEqual(copy);
		expect(after.tick).toBe(before.tick + 1);
		sim.restore(before);
		expect(sim.fullState).toEqual(copy);
		expect(sim.processFrame([IDLE_INPUT, IDLE_INPUT])).toEqual(after);
	});

	it('survives JSON, as a checkpoint must', () => {
		const sim = new TanksSim(CONFIG);
		for (let i = 0; i < 600; i++) sim.processFrame([{ ...IDLE_INPUT, mx: 4, fire: i % 9 < 5 }, IDLE_INPUT]);
		expect(JSON.parse(JSON.stringify(sim.fullState))).toEqual(sim.fullState);
	});
});
