// @vitest-environment node
//
// The real simulation through `@hocti/netplay/lab`: whole matches on virtual time, every machine
// running the real `MatchSession` + `MatchRunner` + `TanksSim` over a lossy datagram link. It is
// what finds a `restore` that leaves something behind, a CPU brain or a draw that does not survive
// re-simulation, and a state that does not survive the wire.
//
// The players are not scripts: each seat aims at the tank it is shown, speculative frames
// included, so a misprediction changes the next input as it does in play.
import { describe, expect, it } from 'vitest';
import { Impairer, PRESETS, Rng, VirtualClock, type LinkImpair } from '@domgame-netkit/netlobby';
import { MatchLab, type LabReport } from '@domgame-netkit/netplay/lab';
import { TanksSim, tanksMatchGame } from '../src/game/matchGame';
import { DIRS } from '../src/game/tables';
import { IDLE_INPUT, type MatchConfig, type TankInput, type TanksState } from '../src/game/types';

type Options = {
	seed: string;
	impair: LinkImpair;
	/** Human seats per machine, host first. */
	machines: readonly number[];
	cpus?: number;
	tuning: { inputDelay: number; rollbackFrames: number };
	mapId?: string;
	score?: MatchConfig['score'];
};

function config(options: Options): MatchConfig {
	const humans = options.machines.reduce((a, b) => a + b, 0);
	const players: MatchConfig['players'] = [];
	for (let i = 0; i < humans; i++) players.push({ controllerIndex: -1, cpu: 0, team: i, color: i });
	for (let i = 0; i < (options.cpus ?? 0); i++)
		players.push({ controllerIndex: -1, cpu: 2, team: humans + i, color: humans + i });
	// Many lives and no clock: the match must still be running when the comparison ends.
	const rules = options.score ? { score: options.score } : {};
	return { mapId: options.mapId ?? 'river', players, timeLimitSec: 0, lives: 3, seed: options.seed, ...rules };
}

function match(options: Options) {
	const clock = new VirtualClock({ auto: false });
	const impairer = new Impairer(clock, new Rng(options.seed), options.impair);
	const booms = new Map<string, number>();
	let first = 0;
	const firstSeat = options.machines.map((seats) => {
		const at = first;
		first += seats;
		return at;
	});
	// eslint-disable-next-line prefer-const -- the players read the lab they are part of
	let lab: MatchLab<MatchConfig, TanksState, TankInput>;
	lab = new MatchLab<MatchConfig, TanksState, TankInput>({
		game: tanksMatchGame,
		createSim: (cfg) => new TanksSim(cfg),
		config: config(options),
		machines: options.machines.map((seats, index) => ({
			id: `m${index}`,
			seats,
			phaseMs: index * 6.1,
			input: (seat, tick) => drive(lab.machine(`m${index}`).sim!.fullState!, firstSeat[index]! + seat, tick),
		})),
		clock,
		wire: impairer,
		tuning: options.tuning,
		presented: (machine, confirmed) =>
			booms.set(machine, (booms.get(machine) ?? 0) + confirmed.events.filter((e) => e.k === 'boom').length),
	});
	return { lab, booms };
}

/** A hand: wander, point the turret at the nearest tank it can see, and keep pulling triggers. */
function drive(state: TanksState, seat: number, tick: number): TankInput {
	const me = state.tanks[seat];
	if (!me?.alive) return IDLE_INPUT;
	let aim = -1;
	let nearest = Infinity;
	state.tanks.forEach((other, i) => {
		if (i === seat || !other.alive) return;
		const d = Math.hypot(other.x - me.x, other.y - me.y);
		if (d >= nearest) return;
		nearest = d;
		aim = ((Math.round((Math.atan2(other.y - me.y, other.x - me.x) / (2 * Math.PI)) * DIRS) % DIRS) + DIRS) % DIRS;
	});
	const leg = Math.floor((tick + seat * 97) / 45) % 8;
	const step = [
		[4, 0],
		[4, 4],
		[0, 4],
		[-4, 2],
		[-4, 0],
		[-2, -4],
		[0, -4],
		[3, -3],
	][leg]!;
	return {
		mx: step[0]!,
		my: step[1]!,
		aim: (tick + seat * 53) % 300 < 40 ? -1 : aim,
		fire: (tick + seat * 7) % 20 < 12,
		special: (tick + seat * 19) % 240 === 0,
		bomb: (tick + seat * 23) % 300 === 0,
		auto: seat % 2 === 0,
		keep: seat % 3 === 0,
		swap: (tick + seat * 31) % 400 === 0,
		swapBack: (tick + seat * 37) % 450 < 40,
		dash: (tick + seat * 41) % 170 === 0,
		gear: (tick + seat * 61) % 500 === 0,
		gearBack: (tick + seat * 43) % 520 < 3,
		weaponPick: -1,
		tirePick: -1,
		dev: -1,
	};
}

function sound(report: LabReport): LabReport {
	expect(report.divergences).toEqual([]);
	for (const machine of report.machines) {
		expect(machine.presentGaps, `${machine.id} skipped confirmed frames`).toBe(0);
		expect(machine.presentRepeats, `${machine.id} presented a frame twice`).toBe(0);
		expect(machine.desyncReports, `${machine.id} reported a desync`).toBe(0);
		expect(machine.stuckReports, `${machine.id} went stuck`).toBe(0);
		expect(machine.checkpointsRejected, `${machine.id} rejected a checkpoint`).toBe(0);
	}
	return report;
}

describe('tanks, whole matches on a simulated datagram link', () => {
	it.each([
		{ preset: 'good', tuning: { inputDelay: 3, rollbackFrames: 0 } },
		{ preset: 'good', tuning: { inputDelay: 2, rollbackFrames: 6 } },
		{ preset: 'bad', tuning: { inputDelay: 2, rollbackFrames: 10 } },
	] as const)('a duel stays one match on a $preset link at $tuning', ({ preset, tuning }) => {
		const { lab, booms } = match({ seed: `duel-${preset}`, impair: PRESETS[preset], machines: [1, 1], tuning });
		lab.run(60_000);
		const report = sound(lab.report());
		expect(report.truthThrough).toBe(report.verifiedThrough);
		expect(report.verifiedThrough).toBeGreaterThan(3000);
		// Every machine was shown the same wrecks, once each, however their frames were confirmed.
		expect(new Set(lab.machines.map((machine) => booms.get(machine.id) ?? 0)).size).toBe(1);
		lab.dispose();
	}, 30_000);

	it('three machines and a CPU tank, through loss and a re-simulated CPU brain', () => {
		const { lab } = match({
			seed: 'party',
			impair: PRESETS.bad,
			machines: [1, 1, 1],
			cpus: 1,
			tuning: { inputDelay: 2, rollbackFrames: 10 },
		});
		lab.run(60_000);
		const report = sound(lab.report());
		expect(report.truthThrough).toBe(report.verifiedThrough);
		expect(report.verifiedThrough).toBeGreaterThan(3000);
		for (const machine of report.machines) expect(machine.rollbacks).toBeGreaterThan(50);
		lab.dispose();
	}, 30_000);

	it('a score match — respawns, the crown, power-ups appearing — through loss and rollback', () => {
		const { lab } = match({
			seed: 'points',
			impair: PRESETS.bad,
			machines: [1, 1],
			cpus: 2,
			tuning: { inputDelay: 2, rollbackFrames: 10 },
			// Far out of reach: the match must still be running when the comparison ends.
			score: { target: 999, hp: 50 },
		});
		lab.run(60_000);
		const report = sound(lab.report());
		expect(report.truthThrough).toBe(report.verifiedThrough);
		expect(report.verifiedThrough).toBeGreaterThan(3000);
		const state = lab.machine('m0').sim!.fullState!;
		expect(state.tanks.reduce((points, t) => points + t.score, 0)).toBeGreaterThan(0);
		lab.dispose();
	}, 30_000);

	it('survives a pause, whose state crosses the wire, and a guest dropping out', () => {
		const { lab } = match({
			seed: 'eventful',
			impair: PRESETS.good,
			machines: [1, 1, 1],
			cpus: 1,
			tuning: { inputDelay: 2, rollbackFrames: 8 },
		});
		lab.run(8000);
		const guest = lab.machine('m1');
		guest.session.requestPause(guest.sim!.fullState!.tick);
		lab.run(2000);
		expect(lab.machines.every((machine) => machine.session.pause?.ready)).toBe(true);
		guest.session.requestResume();
		lab.run(5000);
		lab.crash('m2', 250);
		lab.run(10_000);
		const report = sound(lab.report());
		const survivors = report.machines.filter((machine) => machine.alive);
		expect(survivors).toHaveLength(2);
		expect(report.verifiedThrough).toBeGreaterThan(1000);
		lab.dispose();
	});
});
