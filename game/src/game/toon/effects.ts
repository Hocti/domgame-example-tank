import { PointLight, type Scene } from 'three';
import { t } from '../../i18n';
import { ITEMS } from '../items';
import { DIR_X, DIR_Y } from '../tables';
import type { Ev, TanksState } from '../types';
import type { Models } from './models';

type Burst = { x: number; y: number; start: number; r: number; fire: boolean; seed: number };
type Label = { x: number; y: number; start: number; text: string; color: string };
type Trail = { event: Ev; start: number };

export class Effects {
	private bursts: Burst[] = [];
	private labels: Label[] = [];
	private trails: Trail[] = [];
	private flash = new PointLight(0xffa632, 0, 5, 1.5);
	constructor(scene: Scene) {
		scene.add(this.flash);
	}
	consume(events: readonly Ev[], s: TanksState) {
		for (const e of events) {
			const { k, x, y, n } = e;
			const fire = k === 'boom' || k === 'blast';
			if (
				fire ||
				k === 'break' ||
				k === 'chip' ||
				k === 'hit' ||
				k === 'weak' ||
				k === 'land' ||
				k === 'collapse'
			) {
				const r = k === 'blast' ? Math.max(0.5, n / 10) : k === 'boom' ? 1.2 : k === 'break' ? 0.62 : 0.32;
				this.bursts.push({ x, y, r, fire, start: s.tick, seed: Math.random() * 6.28 });
			} else if (k === 'rail' || k === 'shot' || k === 'charged') {
				this.trails.push({ event: e, start: s.tick });
			} else if (k === 'dmg' || k === 'upgrade' || k === 'earn' || k === 'pay') {
				const text = k === 'upgrade' ? t(ITEMS[n]!.name) : (k === 'earn' ? '+' : '−') + n;
				this.labels.push({ x, y, start: s.tick, text, color: k === 'dmg' ? '#ff9581' : '#ffe374' });
			}
		}
		this.bursts = this.bursts.slice(-64);
		this.labels = this.labels.slice(-32);
		this.trails = this.trails.slice(-48);
	}
	draw(m: Models, s: TanksState, label: (x: number, y: number, text: string, color: string) => void) {
		this.flash.intensity = 0;
		this.bursts = this.bursts.filter(({ x, y, start, r, fire, seed }) => {
			const p = Math.max(0, s.tick - start) / (fire ? 38 : 19);
			if (p >= 1) return false;
			if (fire) {
				const power = Math.max(0, 1 - p * 3) * r * 12;
				if (power > this.flash.intensity) {
					this.flash.intensity = power;
					this.flash.position.set(x, 1.35, y);
				}
				if (p < 0.55) {
					const d = r * (0.2 + Math.sqrt(p) * 2.7);
					m.part('ring', 0xffdc74, x, y, 0.16, d, d, 1, 0, true);
				}
				for (let j = 0; j < 8; j++) {
					const a = seed + j * 2.4,
						q = p + j * 0.018;
					const d = r * Math.max(0.01, Math.sin(Math.min(1, q) * Math.PI) ** 0.55);
					const smoke = q > 0.52;
					m.part(
						'stone',
						smoke ? (j % 2 ? 0x565363 : 0x393947) : q < 0.28 ? 0xffef86 : 0xff701b,
						x + Math.cos(a) * r * q * 0.85,
						y + Math.sin(a) * r * q * 0.85,
						0.35 + r * q * (1 + (j % 3) * 0.5),
						d,
						d,
						d * 1.23,
						a + p,
						!smoke
					);
				}
			}
			for (let n = 0; n < (fire ? 22 : 9); n++) {
				const a = seed + n * 2.4,
					dist = p * r * (1 + (n % 5) * 0.45),
					size = (1 - p) * (0.08 + (n % 3) * 0.055);
				const h = 0.14 + 4 * p * (1 - p) * r * (0.45 + (n % 4) * 0.4);
				m.part(
					'box',
					n % 3 ? 0xffbc42 : 0x484153,
					x + Math.cos(a) * dist,
					y + Math.sin(a) * dist,
					h,
					size,
					size,
					size * 1.7,
					a + p * 11,
					n % 3 !== 0
				);
			}
			return true;
		});
		this.trails = this.trails.filter(({ event: e, start }) => {
			const age = s.tick - start;
			if (e.k === 'rail') {
				if (age >= 15) return false;
				const dx = e.x2 - e.x,
					dy = e.y2 - e.y;
				m.part(
					'box',
					0x87ffff,
					e.x + dx / 2,
					e.y + dy / 2,
					0.52,
					Math.hypot(dx, dy),
					0.16 - age * 0.01,
					0.1,
					Math.atan2(dy, dx),
					true
				);
			} else {
				const tank = s.tanks[e.n];
				if (!tank || age >= 5) return false;
				const d = 0.36 - age * 0.06;
				m.part(
					'stone',
					0xffef91,
					tank.x + DIR_X[tank.dir]! * 0.76,
					tank.y + DIR_Y[tank.dir]! * 0.76,
					0.51,
					d,
					d,
					d,
					age,
					true
				);
			}
			return true;
		});
		this.labels = this.labels.filter((l) => {
			const age = s.tick - l.start;
			if (age > 44) return false;
			label(l.x, l.y - 0.74 - age * 0.023, l.text, l.color);
			return true;
		});
	}
}
