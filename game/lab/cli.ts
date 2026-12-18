/// <reference types="node" />
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { closePool, duelParallel } from './pool';
import {
	count,
	duelConfig,
	emptyTally,
	faceOff,
	loadSnapshot,
	newMatch,
	parsePatch,
	play,
	resume,
	saveSnapshot,
	useTuning,
	type Patch,
	type Tally,
} from './sim';
import { WEAPON_KEYS } from '../src/game/items';
import type { TankState } from '../src/game/types';

const HELP = `pnpm lab <command> — headless CPU-vs-CPU matches on an obstacles-only arena

  duel A B                 A against B, every seed played from both corners
  table                    every loadout of --list against --vs
  matrix                   every loadout of --list against every other
  sweep A B KEY=v1,v2,…    the duel again for each value of one number
  save NAME A B --at F     play to frame F and keep the state in lab/snapshots/NAME.json
  from NAME                play a saved state on (--n reseeded runs; --n 1 replays it exactly)
  trace A B                one match, a line every --every frames: distance, weapon, health, energy
  show NAME                the saved state's arena and tanks

A loadout is keys joined by +: shotgun, flame+hover, shotgun+rail, burst+mortar, cannon+axe.
Options: --n seeds (default 30)  --seed base  --level CPU 1-3, or a list (2,3)  --cap frames (default 7200)
         --vs loadout (default shotgun)  --list a,b,c  --at frame
         --gap G   start face to face, G empty cells apart, on the open row nearest the middle
         --set weapon.column=value | tire.column=value | KEY=value   (repeatable, files untouched)`;

const { values: opt, positionals: pos } = parseArgs({
	allowPositionals: true,
	options: {
		n: { type: 'string', default: '30' },
		seed: { type: 'string', default: 'lab' },
		level: { type: 'string', default: '2,3' },
		cap: { type: 'string', default: '7200' },
		vs: { type: 'string', default: 'shotgun' },
		list: { type: 'string', default: 'cannon,burst,ricochet,shotgun,beam,flame' },
		at: { type: 'string', default: '600' },
		every: { type: 'string', default: '30' },
		set: { type: 'string', multiple: true, default: [] },
		gap: { type: 'string' },
	},
});

const n = Number(opt.n);
const levels = opt.level.split(',').map(Number);
const cap = Number(opt.cap);
const patches = opt.set.map(parsePatch);
const SNAP_DIR = join(import.meta.dirname, 'snapshots');

function duel(a: string, b: string, extra: readonly Patch[] = []): Promise<Tally> {
	const seeds = Array.from({ length: n }, (_, k) => `${opt.seed}${k}`);
	return duelParallel({
		a,
		b,
		seeds,
		levels,
		cap,
		patches: [...patches, ...extra],
		...(opt.gap !== undefined ? { gap: Number(opt.gap) } : {}),
	});
}

function line(label: string, t: Tally): string {
	const games = t.wins + t.losses + t.draws;
	const score = (t.wins + t.draws / 2) / games;
	const bar = '#'.repeat(Math.round(score * 20)).padEnd(20, '.');
	return `${label.padEnd(22)} ${(score * 100).toFixed(0).padStart(3)}%  ${bar}  W${t.wins} L${t.losses} D${t.draws}  ${(t.frames / games / 60).toFixed(1).padStart(5)}s  margin ${(t.margin / games).toFixed(1).padStart(6)}`;
}

async function timed(fn: () => unknown): Promise<void> {
	const t0 = performance.now();
	await fn();
	console.log(`(${((performance.now() - t0) / 1000).toFixed(1)} s)`);
}

function show(name: string): void {
	const snap = loadSnapshot(join(SNAP_DIR, `${name}.json`));
	const s = snap.state;
	const w = snap.map.w;
	const grid = snap.map.rows.map((row, y) =>
		[...row].map((ch, x) => {
			const tile = s.tile[y * w + x]!;
			return tile === 0 ? '.' : tile === 1 ? 'T' : tile === 2 ? 'B' : tile === 3 ? 'R' : tile === 5 ? '#' : ch;
		})
	);
	s.tanks.forEach((t, i) => {
		if (t.alive) grid[Math.floor(t.y)]![Math.floor(t.x)] = String(i);
	});
	console.log(`frame ${s.tick}  patches: ${snap.patches.map((p) => `${p.row}.${p.column}=${p.value}`).join(' ') || 'none'}`);
	console.log(grid.map((r) => r.join('')).join('\n'));
	s.tanks.forEach((t, i) =>
		console.log(
			`seat ${i}: ${t.alive ? 'alive' : 'gone'} at ${t.x.toFixed(2)},${t.y.toFixed(2)}  hp ${t.hp.toFixed(1)} armour ${t.armor.toFixed(1)} mp ${t.mp.toFixed(1)}  weapon ${t.weapon} special ${t.special}×${t.rounds}`
		)
	);
}

const [cmd, ...args] = pos;
switch (cmd) {
	case 'duel': {
		const [a, b] = args;
		if (!a || !b) throw new Error('duel A B');
		await timed(async () => console.log(line(`${a} vs ${b}`, await duel(a, b))));
		break;
	}
	case 'table': {
		console.log(`against ${opt.vs}, ${n} seeds × 2 corners, CPU level ${opt.level}`);
		await timed(async () => {
			for (const a of opt.list.split(',')) console.log(line(a, await duel(a, opt.vs)));
		});
		break;
	}
	case 'matrix': {
		const list = opt.list.split(',');
		console.log(`row's score against column, ${n} seeds × 2 corners, CPU level ${opt.level}`);
		console.log(''.padEnd(10) + list.map((b) => b.slice(0, 8).padStart(9)).join('') + '      avg');
		await timed(async () => {
			const score = list.map(() => list.map(() => 0.5));
			for (let r = 0; r < list.length; r++) {
				for (let k = r + 1; k < list.length; k++) {
					const t = await duel(list[r]!, list[k]!);
					const games = t.wins + t.losses + t.draws;
					score[r]![k] = (t.wins + t.draws / 2) / games;
					score[k]![r] = 1 - score[r]![k]!;
				}
			}
			list.forEach((a, r) => {
				const row = score[r]!;
				const avg = (row.reduce((x, y) => x + y, 0) - 0.5) / (list.length - 1);
				console.log(
					a.slice(0, 10).padEnd(10) +
						row.map((v, k) => (k === r ? '-' : `${(v * 100).toFixed(0)}%`).padStart(9)).join('') +
						`${(avg * 100).toFixed(0)}%`.padStart(9)
				);
			});
		});
		break;
	}
	case 'sweep': {
		const [a, b, spec] = args;
		if (!a || !b || !spec) throw new Error('sweep A B KEY=v1,v2,…');
		const p = parsePatch(spec);
		await timed(async () => {
			for (const v of p.value.split(','))
				console.log(line(`${p.row}.${p.column}=${v}`, await duel(a, b, [{ ...p, value: v }])));
		});
		break;
	}
	case 'save': {
		const [name, a, b] = args;
		if (!name || !a || !b) throw new Error('save NAME A B --at F');
		useTuning(patches);
		const game = newMatch(duelConfig(a, b, opt.seed, levels[0]));
		play(game, Number(opt.at));
		mkdirSync(SNAP_DIR, { recursive: true });
		saveSnapshot(join(SNAP_DIR, `${name}.json`), game, patches);
		show(name);
		break;
	}
	case 'from': {
		const [name] = args;
		if (!name) throw new Error('from NAME');
		const snap = loadSnapshot(join(SNAP_DIR, `${name}.json`));
		useTuning([...snap.patches, ...patches]);
		const tally = emptyTally();
		await timed(() => {
			for (let k = 0; k < n; k++) {
				const out = play(resume(snap, n === 1 ? undefined : String(k)), snap.state.tick + cap);
				count(tally, out, 0, snap.state.tick);
				if (n === 1) console.log(`winner ${out.winner} at frame ${out.frames}, left ${out.left.join(' / ')}`);
			}
			console.log(line(`${name} → seat 0`, tally));
		});
		break;
	}
	case 'trace': {
		const [a, b] = args;
		if (!a || !b) throw new Error('trace A B');
		useTuning(patches);
		const game = newMatch(duelConfig(a, b, opt.seed, levels[0]));
		if (opt.gap !== undefined) faceOff(game, Number(opt.gap));
		const step = Number(opt.every);
		const none = game.fullConst.config.players.map(() => undefined) as never;
		let last = game.fullState.tanks.map((t) => t.hp + t.armor);
		while (game.fullState.phase < 2 && game.fullState.tick < cap) {
			for (let f = 0; f < step; f++) game.processFrame(none);
			const s = game.fullState;
			const [p, q] = s.tanks as [TankState, TankState];
			const now = s.tanks.map((t) => t.hp + t.armor);
			const seat = (t: TankState, k: number): string =>
				`${WEAPON_KEYS[t.weapon]!.padEnd(8)} hp${now[k]!.toFixed(0).padStart(4)} (${(now[k]! - last[k]!).toFixed(0).padStart(4)}) mp${t.mp.toFixed(0).padStart(4)}${t.burn > 0 ? ' burning' : ''}`;
			console.log(
				`${(s.tick / 60).toFixed(1).padStart(6)}s  d ${Math.hypot(p.x - q.x, p.y - q.y).toFixed(1).padStart(4)}  | ${seat(p, 0)} | ${seat(q, 1)}`
			);
			last = now;
		}
		console.log(`winner ${game.fullState.winner}`);
		break;
	}
	case 'show':
		show(args[0] ?? '');
		break;
	default:
		console.log(HELP);
}
await closePool();
