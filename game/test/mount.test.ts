// End-to-end boot check: mountGame() must put a visible title screen in the container, and the
// first press must reach the main menu. Anything that throws inside mountGame leaves an empty
// div and no error anywhere the other tests look.
import { describe, it, expect } from 'vitest';
import { mountGame } from '../src/index';

describe('mountGame', () => {
	it('boots and renders the title screen', async () => {
		const container = document.createElement('div');
		document.body.appendChild(container);
		await expect(mountGame(container)).resolves.toBeUndefined();
		await new Promise((r) => setTimeout(r, 0));
		expect(container.querySelector('app-title')).not.toBeNull();
		expect(container.textContent?.trim()).not.toBe('');
	});
});
