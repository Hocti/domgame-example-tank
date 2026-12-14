// @vitest-environment happy-dom
// The mouse's fixed steps (owner, 2026-12-14): one turn of the wheel is one weapon, one click of
// a side button one tyre, and the side buttons never take the browser back a page.
import { describe, it, expect, afterEach } from 'vitest';
import { MousePointer } from '../src/mouseAim';

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
let mouse: MousePointer | undefined;
afterEach(() => mouse?.dispose());

function setUp(): HTMLElement {
	const area = document.createElement('div');
	document.body.appendChild(area);
	mouse = new MousePointer(area);
	return area;
}

/** Every step handed out over `frames` frames. */
function drain(frames = 12): (string | undefined)[] {
	return Array.from({ length: frames }, () => mouse!.take()).filter((p) => p !== undefined);
}

describe('the mouse wheel and side buttons', () => {
	it('steps one weapon for one turn of the wheel, however many events it arrives in', async () => {
		const area = setUp();
		for (let k = 0; k < 5; k++) area.dispatchEvent(new WheelEvent('wheel', { deltaY: 40, cancelable: true }));
		expect(drain()).toEqual(['swap']);
		await pause(200);
		area.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, cancelable: true }));
		expect(drain()).toEqual(['swapBack']);
	});

	it('steps one tyre a click of a side button, and stops the page going back or forward', () => {
		setUp();
		for (const button of [3, 4]) {
			const down = new MouseEvent('mousedown', { button, cancelable: true, bubbles: true });
			const up = new MouseEvent('mouseup', { button, cancelable: true, bubbles: true });
			window.dispatchEvent(down);
			window.dispatchEvent(up);
			expect(down.defaultPrevented).toBe(true);
			expect(up.defaultPrevented).toBe(true);
			expect(drain()).toEqual([button === 4 ? 'gear' : 'gearBack']);
		}
	});

	it('lets go for a frame between two steps, so each is a press', () => {
		const area = setUp();
		area.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true }));
		window.dispatchEvent(new MouseEvent('mousedown', { button: 4, cancelable: true }));
		expect([mouse!.take(), mouse!.take(), mouse!.take()]).toEqual(['swap', undefined, 'gear']);
	});
});

describe('the middle button', () => {
	it('holds the bomb slot down while pressed on the play area, and never scrolls the page', () => {
		const area = setUp();
		const down = new MouseEvent('mousedown', { button: 1, cancelable: true, bubbles: true });
		area.dispatchEvent(down);
		expect(down.defaultPrevented).toBe(true);
		expect(mouse!.middle).toBe(true);
		window.dispatchEvent(new MouseEvent('mouseup', { button: 1, cancelable: true, bubbles: true }));
		expect(mouse!.middle).toBe(false);
	});
});
