// On-screen controls for a touch screen. They hold a `TankInput` that the match reads alongside
// every controller's (`adaptInputs`' `touch`), already quantised.
//
// Left thumb: one stick, the way to go, whatever the tyre. Right thumb: an aim stick, a fire
// button for shooting the way the hull faces, the special weapon and dash. Here, and only here,
// aiming also fires: a thumb on the aim stick has no finger left for a trigger. Weapons and
// tyres are picked by tapping their icons.
//
// Each control captures its own pointer, so any number of fingers work at once. Positions are
// read against the control's own on-screen rect, which already includes the UI root's scale.
import { aimHeading, stickAxes } from '../game/inputAdapter';
import { NO_SPECIAL, TIRES, TIRE_COUNT, WEAPONS, WEAPON_COUNT, Weapon } from '../game/items';
import { IDLE_INPUT, type TankInput, type TankState } from '../game/types';
import { isTouchDevice } from 'platform_env';
import { settings } from '../store/settings';

/** Whether this machine plays with the on-screen controls. */
export function touchControlsOn(): boolean {
	const mode = settings.get().touch.mode;
	return mode === 'on' || (mode === 'auto' && isTouchDevice());
}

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
	private firing = false;
	private dashing = false;
	private special = false;
	private weaponPick = -1;
	private tirePick = -1;
	private shownKit = '';
	private specialIcon = el('span', 'font-size:1.9em;line-height:1');
	private specialRounds = el(
		'span',
		'position:absolute;right:.2em;bottom:.1em;font-size:1em;font-weight:900;color:#ffd43b'
	);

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
		this.buildStick(this.left, this.move, '🕹️');
		this.buildStick(this.right, this.aim, '🎯');
		this.buildButtons();
	}

	/** This frame's input. A tapped weapon or tyre is reported once. */
	sample(): TankInput {
		const stick = stickAxes(this.move.x, this.move.y);
		const aim = aimHeading(this.aim.x, this.aim.y);
		const out: TankInput = {
			...IDLE_INPUT,
			...stick,
			aim,
			fire: aim >= 0 || this.firing,
			special: this.special,
			dash: this.dashing,
			weaponPick: this.weaponPick,
			tirePick: this.tirePick,
		};
		this.weaponPick = -1;
		this.tirePick = -1;
		return out;
	}

	/** Follow the tank this screen drives: its kit is the icons, its special weapon the special button. */
	sync(t: TankState): void {
		const kit = `${t.weapons}|${t.weapon}|${t.tires}|${t.tire}|${t.alive}|${t.cannonLv}|${t.special}|${Math.ceil(t.rounds)}`;
		if (kit === this.shownKit) return;
		this.shownKit = kit;
		this.buildKit(t);
		this.specialIcon.textContent = t.special >= 0 ? WEAPONS[t.special]!.emoji : NO_SPECIAL;
		this.specialIcon.style.opacity = t.special >= 0 ? '1' : '.35';
		this.specialRounds.textContent = t.special >= 0 ? String(Math.ceil(t.rounds)) : '';
	}

	/** Let go of everything — on pause. */
	release(): void {
		this.move.x = this.move.y = this.aim.x = this.aim.y = 0;
		this.firing = this.dashing = this.special = false;
	}

	//controls======================================================================

	/**
	 * A stick that stays where it is drawn: a thumb anywhere in `zone` pushes it away from the
	 * stick's own centre, so the hand always finds it in the same place.
	 */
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
		nub.appendChild(el('span', 'font-size:2em;line-height:1;color:#10141c', icon));
		base.appendChild(nub);
		zone.appendChild(base);
		let held = -1;
		const show = (): void => {
			nub.style.transform = `translate(${knob.x * 3.4}em,${knob.y * 3.4}em)`;
		};
		const push = (e: PointerEvent): void => {
			const r = base.getBoundingClientRect();
			const reach = r.width * STICK_TRAVEL;
			let x = (e.clientX - (r.left + r.width / 2)) / reach;
			let y = (e.clientY - (r.top + r.height / 2)) / reach;
			const len = Math.hypot(x, y);
			if (len > 1) {
				x /= len;
				y /= len;
			}
			knob.x = x;
			knob.y = y;
			show();
		};
		zone.addEventListener('pointerdown', (e) => {
			if (held >= 0) return;
			held = e.pointerId;
			zone.setPointerCapture(e.pointerId);
			push(e);
			e.preventDefault();
		});
		zone.addEventListener('pointermove', (e) => {
			if (e.pointerId === held) push(e);
		});
		const up = (e: PointerEvent): void => {
			if (e.pointerId !== held) return;
			held = -1;
			knob.x = knob.y = 0;
			show();
		};
		zone.addEventListener('pointerup', up);
		zone.addEventListener('pointercancel', up);
	}

	private buildButtons(): void {
		const special = this.holdButton((on) => (this.special = on), 4.8);
		special.append(this.specialIcon, this.specialRounds);
		const dash = this.holdButton((on) => (this.dashing = on), 4.8);
		dash.appendChild(el('span', 'font-size:1.9em;line-height:1', '⚡'));
		const fire = this.holdButton((on) => (this.firing = on), 6.4);
		fire.appendChild(el('span', 'font-size:2.6em;line-height:1', '💥'));
		this.buttons.append(special, dash, fire);
	}

	private holdButton(set: (on: boolean) => void, size: number): HTMLElement {
		const b = el(
			'div',
			`position:relative;width:${size}em;height:${size}em;border-radius:50%;display:grid;place-items:center;pointer-events:auto;` +
				'background:rgba(255,255,255,.12);border:.2em solid rgba(255,255,255,.4)'
		);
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
						el(
							'span',
							'position:absolute;right:.15em;bottom:.05em;font-size:.9em;font-weight:900;color:#ffd43b',
							tag
						)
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
			row(
				TIRE_COUNT,
				t.tires,
				t.tire,
				(k) => TIRES[k]!.emoji,
				(k) => (this.tirePick = k),
				'#74c0fc'
			),
			row(
				WEAPON_COUNT,
				t.weapons,
				t.weapon,
				(k) => WEAPONS[k]!.emoji,
				(k) => (this.weaponPick = k),
				'#ffd43b',
				(k) => (k === Weapon.cannon ? '★'.repeat(t.cannonLv) : '')
			)
		);
	}
}
customElements.define(TouchControls.tag, TouchControls);
