// The mouse, read for the one seat it aims for (keyboard 1's — `game/inputAdapter.ts`'s
// `mouseSeat`): where the pointer is, and whether its buttons are down. Left is fire, right the
// special weapon, middle the bomb slot (owner, 2026-12-14).
//
// The wheel steps through the weapons (down the next, up the one before) and the side buttons
// through the tyres (forward the next, back the one before) — fixed, never remapped (owner,
// 2026-12-14). One turn of the wheel is one step, however many events the browser splits it into
// (`WHEEL_GAP_MS`), and one click of a side button is one; each is a press of `swap` / `swapBack` /
// `gear` / `gearBack`, handed out a frame at a time with a frame let go between (`take`), as the
// simulation acts on a press's edge. The side and middle buttons are read from mouse events, not
// pointer events: a pointer event only reports the first button to go down, so with fire held they
// would be missed. The side buttons' default — the browser's page back / forward — is stopped
// wherever they are pressed; the middle button's — scrolling the page — on the play area.
//
// It is `live` from the moment the mouse is moved or pressed, and until `rest()`: a mouse lying
// still beside a pad player must not hold their turret on the pointer.
const IGNORED = 'button, app-touch';
/** Milliseconds without a wheel event that end one turn of the wheel: the next event starts another step. */
const WHEEL_GAP_MS = 150;
/** Steps waiting at most. */
const MAX_QUEUED = 2;

export type MousePress = 'swap' | 'swapBack' | 'gear' | 'gearBack';

export class MousePointer {
	live = false;
	x = 0;
	y = 0;
	left = false;
	right = false;
	middle = false;
	private queue: MousePress[] = [];
	private pressed = false;
	/** When the last wheel event came, and which way the turn it belongs to goes. */
	private wheelAt = -Infinity;
	private wheelWay = 0;

	constructor(private area: HTMLElement) {
		area.addEventListener('pointermove', this.onMove);
		area.addEventListener('pointerdown', this.onDown);
		area.addEventListener('wheel', this.onWheel, { passive: false });
		area.addEventListener('mousedown', this.onMiddle);
		window.addEventListener('mousedown', this.onSide, true);
		window.addEventListener('mouseup', this.keepPage, true);
		window.addEventListener('auxclick', this.keepPage, true);
		window.addEventListener('pointerup', this.onUp);
		window.addEventListener('blur', this.rest);
	}

	dispose(): void {
		this.area.removeEventListener('pointermove', this.onMove);
		this.area.removeEventListener('pointerdown', this.onDown);
		this.area.removeEventListener('wheel', this.onWheel);
		this.area.removeEventListener('mousedown', this.onMiddle);
		window.removeEventListener('mousedown', this.onSide, true);
		window.removeEventListener('mouseup', this.keepPage, true);
		window.removeEventListener('auxclick', this.keepPage, true);
		window.removeEventListener('pointerup', this.onUp);
		window.removeEventListener('blur', this.rest);
	}

	/** This frame's step of the wheel or a side button, if any: never two frames running. */
	take(): MousePress | undefined {
		if (this.pressed) {
			this.pressed = false;
			return undefined;
		}
		const next = this.queue.shift();
		this.pressed = next !== undefined;
		return next;
	}

	private push(press: MousePress): void {
		if (this.queue.length < MAX_QUEUED) this.queue.push(press);
	}

	private onWheel = (e: WheelEvent): void => {
		e.preventDefault();
		const way = Math.sign(e.deltaY);
		if (way === 0) return;
		const fresh = e.timeStamp - this.wheelAt > WHEEL_GAP_MS || way !== this.wheelWay;
		this.wheelAt = e.timeStamp;
		this.wheelWay = way;
		if (fresh) this.push(way > 0 ? 'swap' : 'swapBack');
	};

	/** Back (3) and forward (4): the tyres, and never the browser's page back / forward. */
	private onSide = (e: MouseEvent): void => {
		if (e.button !== 3 && e.button !== 4) return;
		e.preventDefault();
		this.push(e.button === 4 ? 'gear' : 'gearBack');
	};

	private onMiddle = (e: MouseEvent): void => {
		if (e.button !== 1 || (e.target as Element).closest(IGNORED)) return;
		e.preventDefault();
		this.live = true;
		this.middle = true;
	};

	private keepPage = (e: MouseEvent): void => {
		if (e.button === 1) this.middle = false;
		if (e.button === 3 || e.button === 4) e.preventDefault();
	};

	/** Let go of the turret and every button until the mouse is next moved or pressed. */
	rest = (): void => {
		this.live = this.left = this.right = this.middle = false;
	};

	private onMove = (e: PointerEvent): void => {
		if (e.pointerType !== 'mouse') return;
		this.live = true;
		this.x = e.clientX;
		this.y = e.clientY;
	};

	private onDown = (e: PointerEvent): void => {
		if (e.pointerType !== 'mouse' || (e.target as Element).closest(IGNORED)) return;
		this.onMove(e);
		if (e.button === 0) this.left = true;
		if (e.button === 2) this.right = true;
	};

	private onUp = (e: PointerEvent): void => {
		if (e.pointerType !== 'mouse') return;
		if (e.button === 0) this.left = false;
		if (e.button === 2) this.right = false;
	};
}
