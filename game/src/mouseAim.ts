// The mouse, read for the one seat it aims for (keyboard 1's — `game/inputAdapter.ts`'s
// `mouseSeat`): where the pointer is, and whether its two buttons are down. Left is fire, right
// is the special weapon.
//
// It is `live` from the moment the mouse is moved or pressed, and until `rest()`: a mouse lying
// still beside a pad player must not hold their turret on the pointer.
const IGNORED = 'button, app-touch';

export class MousePointer {
	live = false;
	x = 0;
	y = 0;
	left = false;
	right = false;

	constructor(private area: HTMLElement) {
		area.addEventListener('pointermove', this.onMove);
		area.addEventListener('pointerdown', this.onDown);
		window.addEventListener('pointerup', this.onUp);
		window.addEventListener('blur', this.rest);
	}

	dispose(): void {
		this.area.removeEventListener('pointermove', this.onMove);
		this.area.removeEventListener('pointerdown', this.onDown);
		window.removeEventListener('pointerup', this.onUp);
		window.removeEventListener('blur', this.rest);
	}

	/** Let go of the turret and both buttons until the mouse is next moved or pressed. */
	rest = (): void => {
		this.live = this.left = this.right = false;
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
