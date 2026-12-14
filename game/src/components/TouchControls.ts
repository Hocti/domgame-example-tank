// On-screen controls for a touch screen. They hold a `TankInput` that the match reads alongside
// every controller's (`adaptInputs`' `touch`), already quantised.
//
// Left thumb: one stick, the way to go, whatever the tyre. Right thumb: an aim stick, a fire
// button for shooting the way the hull faces, the special weapon, the bomb slot and dash. Here, and only here,
// aiming also fires: a thumb on the aim stick has no finger left for a trigger. Weapons and
// tyres are picked by tapping their icons. A button that has to wait — fire after a shot, the
// special weapon, the bomb slot, dash — fills with a disc that grows as the wait runs out.
//
// Each control captures its own pointer, so any number of fingers work at once. Positions are
// read against the control's own on-screen rect, which already includes the UI root's scale.
//
// Where each stick and button sits, and how big it is, is the player's (`settings.touch.layout`,
// Settings › Controls › Touch layout). In `edit` mode nothing is played: a finger drags a control.
import { aimHeading, stickAxes } from '../game/inputAdapter';
import { NO_BOMB, NO_SPECIAL, TIRES, TIRE_COUNT, WEAPONS, WEAPON_COUNT, Weapon, isHeld } from '../game/items';
import { IDLE_INPUT, type TankInput, type TankState } from '../game/types';
import { isTouchDevice } from 'platform_env';
import { iconElement, iconUrl } from '../icons';
import { settings, TOUCH_PARTS, type TouchPart, type TouchSpot } from '../store/settings';

/** Whether this machine plays with the on-screen controls. */
export function touchControlsOn(): boolean {
	const mode = settings.get().touch.mode;
	return mode === 'on' || (mode === 'auto' && isTouchDevice());
}

/** Where a finger is on a stick, −1..1 on each axis. */
type Knob = { x: number; y: number };

/** The disc inside a button that grows while its wait runs out. `full` is the wait it is counting down. */
type Gauge = { fill: HTMLElement; full: number; last: number; shown: number };

/** The weapons of `owned` a tap can hold: no tools, no special weapons. */
function heldOf(owned: number): number {
	let mask = 0;
	for (let w = 0; w < WEAPON_COUNT; w++) if (isHeld(w)) mask |= 1 << w;
	return owned & mask;
}

const STICK_TRAVEL = 0.42;
/** A stick's base, and the square round it where a thumb still pushes it, in em at size 100%. */
const STICK_EM = 11;
const STICK_ZONE_EM = 20;
const BUTTON_EM: Record<HoldPart, number> = { fire: 6.4, special: 4.8, dash: 4.8, bomb: 4.8 };
type HoldPart = 'fire' | 'special' | 'dash' | 'bomb';

function el(tag: string, css: string, text = ''): HTMLElement {
	const e = document.createElement(tag);
	e.style.cssText = css;
	e.textContent = text;
	return e;
}

/** An icon that sits over a button's gauge. */
function pictured(icon: string, size: string): HTMLImageElement {
	const img = iconElement(icon, size);
	img.style.position = 'relative';
	return img;
}

export class TouchControls extends HTMLElement {
	static readonly tag = 'app-touch';

	private move: Knob = { x: 0, y: 0 };
	private aim: Knob = { x: 0, y: 0 };
	private firing = false;
	private dashing = false;
	private special = false;
	private bombing = false;
	private weaponPick = -1;
	private tirePick = -1;
	/** The aim stick's last heading: the frame it is let go still points there, so a charged shell goes where it was aimed. */
	private lastAim = -1;
	private fireGauge?: Gauge;
	private specialGauge?: Gauge;
	private bombGauge?: Gauge;
	private dashGauge?: Gauge;
	private shownKit = '';
	private specialIcon = pictured(NO_SPECIAL, '1.9em');
	private bombIcon = pictured(NO_BOMB, '1.9em');
	private specialRounds = el(
		'span',
		'position:absolute;right:.2em;bottom:.1em;font-size:1em;font-weight:900;color:#ffd43b'
	);

	/** Each control's outer box, placed by its spot in the layout. */
	private parts = {} as Record<TouchPart, HTMLElement>;
	private kit = el(
		'div',
		'position:absolute;left:50%;bottom:5%;transform:translateX(-50%);display:flex;flex-direction:column;gap:.5em;align-items:center;pointer-events:auto;max-width:34%'
	);
	/** Set for the layout screen: a finger drags a control instead of playing it. */
	private editing?: { selected: TouchPart; moved: (part: TouchPart, spot: TouchSpot) => void };
	private layout = structuredClone(settings.get().touch.layout);

	connectedCallback(): void {
		const { size, opacity } = settings.get().touch;
		this.style.cssText = `position:absolute;inset:0;pointer-events:none;touch-action:none;user-select:none;-webkit-user-select:none;font-size:${size / 100}rem;opacity:${opacity / 100}`;
		this.replaceChildren();
		this.parts.move = this.buildStick(this.move, 'ui-stick');
		this.parts.aim = this.buildStick(this.aim, 'ui-aim');
		this.buildButtons();
		for (const part of TOUCH_PARTS) {
			this.place(part);
			this.append(this.parts[part]);
		}
		if (!this.editing) this.append(this.kit);
		this.showSelected();
	}

	/**
	 * The layout screen's mode: nothing is played, a finger drags whichever control it lands on, and
	 * `selected` is outlined. `moved` hears every drag.
	 */
	edit(selected: TouchPart, moved: (part: TouchPart, spot: TouchSpot) => void): void {
		this.editing = { selected, moved };
		this.kit.remove();
		this.showSelected();
	}

	/** Put the controls where `layout` says, and outline `selected`. */
	setLayout(layout: Record<TouchPart, TouchSpot>, selected: TouchPart): void {
		this.layout = structuredClone(layout);
		for (const part of TOUCH_PARTS) this.place(part);
		if (this.editing) this.editing.selected = selected;
		this.showSelected();
	}

	private place(part: TouchPart): void {
		const box = this.parts[part];
		const spot = this.layout[part];
		if (!box) return;
		box.style.left = `${spot.x}%`;
		box.style.top = `${spot.y}%`;
		box.style.fontSize = `${spot.size / 100}em`;
	}

	private showSelected(): void {
		for (const part of TOUCH_PARTS) {
			const on = this.editing?.selected === part;
			if (this.parts[part])
				this.parts[part].style.outline = on
					? '.25em dashed #ffd43b'
					: this.editing
						? '.15em dashed rgba(255,255,255,.35)'
						: '';
		}
	}

	/** A drag on the layout screen: the control's centre follows the finger. */
	private dragTo(part: TouchPart, e: PointerEvent): void {
		const r = this.getBoundingClientRect();
		if (!this.editing || r.width <= 0 || r.height <= 0) return;
		const pct = (v: number) => Math.round(Math.max(0, Math.min(100, v)) * 10) / 10;
		const spot = {
			...this.layout[part],
			x: pct(((e.clientX - r.left) / r.width) * 100),
			y: pct(((e.clientY - r.top) / r.height) * 100),
		};
		this.layout[part] = spot;
		this.place(part);
		this.editing.selected = part;
		this.showSelected();
		this.editing.moved(part, spot);
	}

	/** A control's outer box: centred on its spot, and dragged rather than played on the layout screen. */
	private box(part: TouchPart, em: number, css = ''): HTMLElement {
		const b = el(
			'div',
			`position:absolute;width:${em}em;height:${em}em;transform:translate(-50%,-50%);pointer-events:auto;border-radius:1em;${css}`
		);
		b.addEventListener('pointerdown', (e) => {
			if (!this.editing) return;
			b.setPointerCapture(e.pointerId);
			this.dragTo(part, e);
			e.preventDefault();
			e.stopImmediatePropagation();
		});
		b.addEventListener('pointermove', (e) => {
			if (this.editing && b.hasPointerCapture(e.pointerId)) this.dragTo(part, e);
		});
		return b;
	}

	/** This frame's input. A tapped weapon or tyre is reported once. */
	sample(): TankInput {
		const stick = stickAxes(this.move.x, this.move.y);
		const pushed = aimHeading(this.aim.x, this.aim.y);
		const aim = pushed >= 0 ? pushed : this.lastAim;
		this.lastAim = pushed;
		const out: TankInput = {
			...IDLE_INPUT,
			...stick,
			aim,
			fire: pushed >= 0 || this.firing,
			special: this.special,
			bomb: this.bombing,
			dash: this.dashing,
			weaponPick: this.weaponPick,
			tirePick: this.tirePick,
		};
		this.weaponPick = -1;
		this.tirePick = -1;
		return out;
	}

	/**
	 * Follow the tank this screen drives: its kit is the icons, its special weapon the special
	 * button. A player's boss has `arms` instead — its armaments, the one in use, a tap picking one.
	 */
	sync(t: TankState, arms?: { icons: readonly string[]; current: number }): void {
		this.meter(this.fireGauge, t.cooldown);
		this.meter(this.specialGauge, t.specialCd);
		this.meter(this.bombGauge, t.bombCd);
		this.meter(this.dashGauge, t.dashCd);
		const kit = arms
			? `arms|${arms.current}|${t.alive}`
			: `${t.weapons}|${t.weapon}|${t.tires}|${t.tire}|${t.alive}|${t.charger}|${t.special}|${Math.ceil(t.rounds)}|${t.bomb}`;
		if (kit === this.shownKit) return;
		this.shownKit = kit;
		this.buildKit(t, arms);
		this.specialIcon.src = iconUrl(t.special >= 0 ? WEAPONS[t.special]!.icon : NO_SPECIAL);
		this.specialIcon.style.opacity = t.special >= 0 ? '1' : '.35';
		this.specialRounds.textContent = t.special >= 0 ? String(Math.ceil(t.rounds)) : '';
		this.bombIcon.src = iconUrl(t.bomb >= 0 ? WEAPONS[t.bomb]!.icon : NO_BOMB);
		this.bombIcon.style.opacity = t.bomb >= 0 ? '1' : '.35';
	}

	/** Hold weapon `k` from the next frame, as tapping its icon does: the HUD's own icons call this too. */
	pick(k: number): void {
		this.weaponPick = k;
	}

	/** Let go of everything — on pause. */
	release(): void {
		this.move.x = this.move.y = this.aim.x = this.aim.y = 0;
		this.lastAim = -1;
		this.firing = this.dashing = this.special = this.bombing = false;
	}

	/** Grow a button's disc by how much of its wait has gone; none at all once it is ready. */
	private meter(g: Gauge | undefined, wait: number): void {
		if (!g) return;
		if (wait > g.last) g.full = wait;
		g.last = wait;
		const gone = wait > 0 && g.full > 0 ? Math.round((1 - wait / g.full) * 40) / 40 : 0;
		if (gone === g.shown) return;
		g.shown = gone;
		g.fill.style.transform = `scale(${gone})`;
	}

	private gauge(button: HTMLElement): Gauge {
		const fill = el(
			'div',
			'position:absolute;inset:8%;border-radius:50%;background:rgba(77,171,247,.7);box-shadow:0 0 .4em rgba(165,216,255,.9);transform:scale(0);pointer-events:none'
		);
		button.prepend(fill);
		return { fill, full: 0, last: 0, shown: 0 };
	}

	//controls======================================================================

	/**
	 * A stick that stays where it is drawn: a thumb anywhere in the square round it pushes it away
	 * from its own centre, so the hand always finds it in the same place.
	 */
	private buildStick(knob: Knob, icon: string): HTMLElement {
		const part: TouchPart = knob === this.move ? 'move' : 'aim';
		const zone = this.box(part, STICK_ZONE_EM, 'display:grid;place-items:center');
		const base = el(
			'div',
			`width:${STICK_EM}em;height:${STICK_EM}em;border-radius:50%;pointer-events:none;` +
				'background:rgba(255,255,255,.08);border:.2em solid rgba(255,255,255,.35);display:grid;place-items:center'
		);
		const nub = el(
			'div',
			'width:4.8em;height:4.8em;border-radius:50%;background:rgba(255,255,255,.55);display:grid;place-items:center'
		);
		nub.appendChild(iconElement(icon, '2.6em'));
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
		return zone;
	}

	private buildButtons(): void {
		const special = this.holdButton('special', (on) => (this.special = on));
		special.append(this.specialIcon, this.specialRounds);
		const bomb = this.holdButton('bomb', (on) => (this.bombing = on));
		bomb.append(this.bombIcon);
		this.bombGauge = this.gauge(bomb);
		const dash = this.holdButton('dash', (on) => (this.dashing = on));
		dash.appendChild(pictured('ui-dash', '1.9em'));
		const fire = this.holdButton('fire', (on) => (this.firing = on));
		fire.appendChild(pictured('fx-boom', '2.6em'));
		this.specialGauge = this.gauge(special);
		this.dashGauge = this.gauge(dash);
		this.fireGauge = this.gauge(fire);
	}

	private holdButton(part: HoldPart, set: (on: boolean) => void): HTMLElement {
		const b = this.box(
			part,
			BUTTON_EM[part],
			'border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.12);border:.2em solid rgba(255,255,255,.4)'
		);
		this.parts[part] = b;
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

	/** The owned weapons and tyres as icons — a boss's armaments instead, with `arms`; a tap picks one. */
	private buildKit(t: TankState, arms?: { icons: readonly string[]; current: number }): void {
		this.kit.replaceChildren();
		if (!t.alive) return;
		const row = (
			count: number,
			owned: number,
			current: number,
			icon: (k: number) => string,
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
				b.appendChild(iconElement(icon(k), '2.2em'));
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
		if (arms) {
			this.kit.append(
				row(
					arms.icons.length,
					(1 << arms.icons.length) - 1,
					arms.current,
					(k) => arms.icons[k]!,
					(k) => (this.weaponPick = k),
					'#ffd43b'
				)
			);
			return;
		}
		this.kit.append(
			row(
				TIRE_COUNT,
				t.tires,
				t.tire,
				(k) => TIRES[k]!.icon,
				(k) => (this.tirePick = k),
				'#74c0fc'
			),
			row(
				WEAPON_COUNT,
				heldOf(t.weapons),
				t.weapon,
				(k) => WEAPONS[k]!.icon,
				(k) => (this.weaponPick = k),
				'#ffd43b',
				(k) => (k === Weapon.cannon && t.charger ? '★' : '')
			)
		);
	}
}
customElements.define(TouchControls.tag, TouchControls);
