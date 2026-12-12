// On-screen controls for a touch screen. They hold a `TankInput` that the match reads alongside
// every controller's (`adaptInputs`' `touch`), already quantised.
//
// Left thumb: a stick for the tyres that go where the stick points; for tank-steered tyres, a
// throttle slider and two turn buttons, so driving straight never fights the steering. Right
// thumb: an aim stick that turns the turret and fires once pushed, a fire button for shooting
// where the turret points, and dash. Weapons and tyres are picked by tapping their icons.
//
// Each control captures its own pointer, so any number of fingers work at once. Positions are
// read against the control's own on-screen rect, which already includes the UI root's scale.
import { aimHeading, stickAxes } from '../game/inputAdapter';
import { TIRES, TIRE_COUNT, WEAPONS, WEAPON_COUNT, Weapon } from '../game/items';
import { IDLE_INPUT, type TankInput, type TankState } from '../game/types';
import { isTouchDevice } from 'platform_env';
import { settings } from '../store/settings';

/** Whether this machine plays with the on-screen controls. */
export function touchControlsOn(): boolean {
	const mode = settings.get().touch.mode;
	return mode === 'on' || (mode === 'auto' && isTouchDevice());
}

type Steering = 'tank' | 'direct';
/** Where a finger is on a stick, −1..1 on each axis. */
type Knob = { x: number; y: number };

const STICK_TRAVEL = 0.42;

function el(tag: string, css: string, text = ''): HTMLElement {
	const e = document.createElement(tag);
	e.style.cssText = css;
	e.textContent = text;
	return e;
}

export class TouchControls extends HTMLElement {
	static readonly tag = 'app-touch';

	private move: Knob = { x: 0, y: 0 };
	private aim: Knob = { x: 0, y: 0 };
	private throttle = 0;
	private turn = 0;
	private firing = false;
	private dashing = false;
	private weaponPick = -1;
	private tirePick = -1;
	private steering: Steering | '' = '';
	private shownKit = '';

	private left = el('div', 'position:absolute;left:0;bottom:0;width:38%;height:62%;pointer-events:auto');
	private right = el('div', 'position:absolute;right:0;bottom:0;width:24%;height:62%;pointer-events:auto');
	private buttons = el(
		'div',
		'position:absolute;right:25%;bottom:4%;display:flex;flex-direction:column;gap:1.2em;align-items:center;pointer-events:auto'
	);
	private kit = el(
		'div',
		'position:absolute;left:50%;bottom:5%;transform:translateX(-50%);display:flex;flex-direction:column;gap:.5em;align-items:center;pointer-events:auto;max-width:34%'
	);

	connectedCallback(): void {
		const { size, opacity } = settings.get().touch;
		this.style.cssText = `position:absolute;inset:0;pointer-events:none;touch-action:none;user-select:none;-webkit-user-select:none;font-size:${size / 100}rem;opacity:${opacity / 100}`;
		this.replaceChildren(this.left, this.right, this.buttons, this.kit);
		this.buildAim();
		this.buildButtons();
	}

	/** This frame's input. A tapped weapon or tyre is reported once. */
	sample(): TankInput {
		const stick = this.steering === 'tank' ? { mx: this.turn * 4, my: Math.round(this.throttle * 4) } : stickAxes(this.move.x, this.move.y);
		const aim = aimHeading(this.aim.x, this.aim.y);
		const out: TankInput = {
			...IDLE_INPUT,
			...stick,
			aim,
			fire: aim >= 0 || this.firing,
			dash: this.dashing,
			weaponPick: this.weaponPick,
			tirePick: this.tirePick,
		};
		this.weaponPick = -1;
		this.tirePick = -1;
		return out;
	}

	/** Follow the tank this screen drives: its steering decides the left thumb, its kit the icons. */
	sync(t: TankState, steering: Steering): void {
		const want: Steering = settings.get().touch.steering === 'stick' ? 'direct' : steering;
		if (want !== this.steering) {
			this.steering = want;
			this.release();
			// A fresh zone, so the listeners of the shape it replaces go with it.
			const zone = el('div', 'position:absolute;inset:0');
			this.left.replaceChildren(zone);
			if (want === 'tank') this.buildTankDrive(zone);
			else this.buildStick(zone, this.move, '🕹️');
		}
		const kit = `${t.weapons}|${t.weapon}|${t.tires}|${t.tire}|${t.alive}|${t.cannonLv}|${Math.ceil(t.ammo[t.weapon] ?? 0)}`;
		if (kit !== this.shownKit) {
			this.shownKit = kit;
			this.buildKit(t);
		}
	}

	/** Let go of everything — on pause, and when the left thumb changes shape under a finger. */
	release(): void {
		this.move.x = this.move.y = this.aim.x = this.aim.y = 0;
		this.throttle = this.turn = 0;
		this.firing = this.dashing = false;
	}

	//controls======================================================================

	/** A floating stick: it appears where the thumb lands inside `zone` and follows it from there. */
	private buildStick(zone: HTMLElement, knob: Knob, icon: string): void {
		const base = el(
			'div',
			'position:absolute;left:28%;bottom:22%;width:11em;height:11em;margin:-5.5em;border-radius:50%;' +
				'background:rgba(255,255,255,.08);border:.2em solid rgba(255,255,255,.35);display:grid;place-items:center'
		);
		const nub = el(
			'div',
			'width:4.8em;height:4.8em;border-radius:50%;background:rgba(255,255,255,.55);display:grid;place-items:center'
		);
		nub.appendChild(el('span', 'font-size:2em;line-height:1', icon));
		base.appendChild(nub);
		zone.appendChild(base);
		const rest = { left: base.style.left, bottom: base.style.bottom };
		let origin = { x: 0, y: 0 };
		let held = -1;
		const show = (): void => {
			nub.style.transform = `translate(${knob.x * 3.4}em,${knob.y * 3.4}em)`;
		};
		zone.addEventListener('pointerdown', (e) => {
			if (held >= 0) return;
			held = e.pointerId;
			zone.setPointerCapture(e.pointerId);
			const r = zone.getBoundingClientRect();
			base.style.left = `${((e.clientX - r.left) / r.width) * 100}%`;
			base.style.bottom = `${((r.bottom - e.clientY) / r.height) * 100}%`;
			origin = { x: e.clientX, y: e.clientY };
			e.preventDefault();
		});
		zone.addEventListener('pointermove', (e) => {
			if (e.pointerId !== held) return;
			const reach = base.getBoundingClientRect().width * STICK_TRAVEL;
			let x = (e.clientX - origin.x) / reach;
			let y = (e.clientY - origin.y) / reach;
			const len = Math.hypot(x, y);
			if (len > 1) {
				x /= len;
				y /= len;
			}
			knob.x = x;
			knob.y = y;
			show();
		});
		const up = (e: PointerEvent): void => {
			if (e.pointerId !== held) return;
			held = -1;
			knob.x = knob.y = 0;
			base.style.left = rest.left;
			base.style.bottom = rest.bottom;
			show();
		};
		zone.addEventListener('pointerup', up);
		zone.addEventListener('pointercancel', up);
	}

	/** Tank steering: a throttle slider that springs back to a stop, and two turn buttons. */
	private buildTankDrive(zone: HTMLElement): void {
		const track = el(
			'div',
			'position:absolute;left:6%;bottom:8%;width:6.5em;height:21em;border-radius:3.25em;' +
				'background:rgba(255,255,255,.08);border:.2em solid rgba(255,255,255,.35)'
		);
		const thumb = el(
			'div',
			'position:absolute;left:50%;top:50%;width:5.6em;height:5.6em;margin:-2.8em;border-radius:50%;' +
				'background:rgba(255,255,255,.55);display:grid;place-items:center'
		);
		thumb.appendChild(el('span', 'font-size:2.2em;line-height:1;color:#10141c', '⇕'));
		track.appendChild(thumb);
		let held = -1;
		const set = (clientY: number): void => {
			const r = track.getBoundingClientRect();
			const v = (clientY - (r.top + r.height / 2)) / (r.height / 2 - r.width / 2);
			this.throttle = Math.abs(v) < 0.12 ? 0 : Math.max(-1, Math.min(1, v));
			thumb.style.transform = `translateY(${this.throttle * 7.7}em)`;
		};
		track.addEventListener('pointerdown', (e) => {
			held = e.pointerId;
			track.setPointerCapture(e.pointerId);
			set(e.clientY);
			e.preventDefault();
		});
		track.addEventListener('pointermove', (e) => {
			if (e.pointerId === held) set(e.clientY);
		});
		const up = (e: PointerEvent): void => {
			if (e.pointerId !== held) return;
			held = -1;
			this.throttle = 0;
			thumb.style.transform = '';
		};
		track.addEventListener('pointerup', up);
		track.addEventListener('pointercancel', up);

		const turns = el('div', 'position:absolute;left:34%;bottom:12%;display:flex;gap:1.2em');
		turns.append(this.holdButton('⟲', (on) => (this.turn = on ? -1 : this.turn === -1 ? 0 : this.turn)));
		turns.append(this.holdButton('⟳', (on) => (this.turn = on ? 1 : this.turn === 1 ? 0 : this.turn)));
		zone.append(track, turns);
	}

	private buildAim(): void {
		this.buildStick(this.right, this.aim, '🎯');
	}

	private buildButtons(): void {
		this.buttons.append(
			this.holdButton('⚡', (on) => (this.dashing = on), 4.8),
			this.holdButton('💥', (on) => (this.firing = on), 6.4)
		);
	}

	private holdButton(label: string, set: (on: boolean) => void, size = 6): HTMLElement {
		const b = el(
			'div',
			`width:${size}em;height:${size}em;border-radius:50%;display:grid;place-items:center;pointer-events:auto;` +
				'background:rgba(255,255,255,.12);border:.2em solid rgba(255,255,255,.4)'
		);
		b.appendChild(el('span', `font-size:${size * 0.4}em;line-height:1`, label));
		let held = -1;
		b.addEventListener('pointerdown', (e) => {
			held = e.pointerId;
			b.setPointerCapture(e.pointerId);
			b.style.background = 'rgba(255,255,255,.45)';
			set(true);
			e.preventDefault();
		});
		const up = (e: PointerEvent): void => {
			if (e.pointerId !== held) return;
			held = -1;
			b.style.background = 'rgba(255,255,255,.12)';
			set(false);
		};
		b.addEventListener('pointerup', up);
		b.addEventListener('pointercancel', up);
		return b;
	}

	/** The owned weapons and tyres as icons; a tap picks one. */
	private buildKit(t: TankState): void {
		this.kit.replaceChildren();
		if (!t.alive) return;
		const row = (
			count: number,
			owned: number,
			current: number,
			emoji: (k: number) => string,
			pick: (k: number) => void,
			ring: string,
			badge: (k: number) => string = () => ''
		) => {
			const r = el('div', 'display:flex;flex-wrap:wrap;justify-content:center;gap:.35em');
			for (let k = 0; k < count; k++) {
				if (!(owned & (1 << k))) continue;
				const on = k === current;
				const b = el(
					'div',
					'position:relative;width:3.6em;height:3.6em;border-radius:.8em;display:grid;place-items:center;' +
						`background:${on ? ring + '55' : 'rgba(0,0,0,.45)'};border:.2em solid ${on ? ring : 'rgba(255,255,255,.25)'}`
				);
				b.appendChild(el('span', 'font-size:1.9em;line-height:1', emoji(k)));
				const tag = badge(k);
				if (tag)
					b.appendChild(
						el('span', 'position:absolute;right:.15em;bottom:.05em;font-size:.9em;font-weight:900;color:#ffd43b', tag)
					);
				b.addEventListener('pointerdown', (e) => {
					pick(k);
					e.preventDefault();
				});
				r.appendChild(b);
			}
			return r;
		};
		this.kit.append(
			row(TIRE_COUNT, t.tires, t.tire, (k) => TIRES[k]!.emoji, (k) => (this.tirePick = k), '#74c0fc'),
			row(
				WEAPON_COUNT,
				t.weapons,
				t.weapon,
				(k) => WEAPONS[k]!.emoji,
				(k) => (this.weaponPick = k),
				'#ffd43b',
				(k) => (k === Weapon.cannon ? '★'.repeat(t.cannonLv) : WEAPONS[k]!.ammo ? String(Math.ceil(t.ammo[k]!)) : '')
			)
		);
	}
}
customElements.define(TouchControls.tag, TouchControls);
