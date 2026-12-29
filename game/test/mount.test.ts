// End-to-end boot check: mountGame() must show the start prompt, and the
// first press must reach the main menu. Anything that throws inside mountGame leaves an empty
// div and no error anywhere the other tests look.
import { describe, it, expect, vi } from 'vitest';
import { UIMaster } from 'domgameui';
import { nav } from '../src/app';
import { changeLanguage } from '../src/i18n';
import { mountGame } from '../src/index';

// happy-dom has no image decoder. Exercise the real manifest and asset manager.
vi.mock('pixi.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('pixi.js')>()),
	Assets: {
		load: vi.fn(async () => ({ source: { resource: { toDataURL: () => 'data:image/png;base64,' } } })),
		unload: vi.fn(),
	},
}));
vi.mock('../src/game/render', () => ({ prepareBlocks: vi.fn() }));

describe('mountGame', () => {
	it('boots and reports both WebRTC and online service failures', async () => {
		const container = document.createElement('div');
		document.body.appendChild(container);
		await expect(mountGame(container)).resolves.toBeUndefined();
		await new Promise((r) => setTimeout(r, 0));
		const menu = container.querySelector('app-mainmenu');
		const logo = menu?.querySelector('h1');
		const radar = menu?.querySelector('.tank-radar');
		expect(logo).not.toBeNull();
		expect(radar).not.toBeNull();
		expect(menu?.querySelector('.tank-start-prompt')).not.toBeNull();
		expect(menu?.querySelector('app-btn[name=campaign]')).toBeNull();
		const touch = (type: string) => new PointerEvent(type, { bubbles: true, pointerType: 'touch', pointerId: 2 });
		menu!.querySelector('.tank-start-prompt')!.dispatchEvent(touch('pointerdown'));
		await vi.waitFor(() => expect(menu?.querySelector('app-btn[name=campaign].active')).not.toBeNull());
		expect(menu?.querySelector('.tank-start-prompt')).toBeNull();
		expect(menu?.querySelector('h1')).toBe(logo);
		expect(menu?.querySelector('.tank-radar')).toBe(radar);
		// A browser can retarget the rest of that gesture to the newly visible Online button.
		const online = menu!.querySelector('app-btn[name=online] button')!;
		const pressed = vi.fn();
		online.closest('app-btn')!.addEventListener('callback', pressed);
		for (const type of ['contextmenu', 'pointerup', 'click']) online.dispatchEvent(touch(type));
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(pressed).not.toHaveBeenCalled();
		expect(menu!.querySelector('app-btn[name=campaign].active')).not.toBeNull();
		nav.toTitle();
		await vi.waitFor(() => expect(menu?.querySelector('.tank-start-prompt')).not.toBeNull());
		expect(menu?.querySelector('.tank-radar')).toBe(radar);

		try {
			changeLanguage('en');
			Object.defineProperty(navigator, 'locks', {
				configurable: true,
				value: { request: (_name: string, callback: () => unknown) => callback() },
			});
			const fetch = vi.fn(async () => Response.json({}, { status: 503 }));
			vi.stubGlobal('fetch', fetch);
			vi.stubGlobal('RTCPeerConnection', undefined);

			nav.toOnline({ room: 'abcdefgh23' });
			await vi.waitFor(
				() =>
					expect(container.querySelector('app-alert')?.textContent ?? '').toContain(
						'return to the main menu'
					),
				{ timeout: 2500 }
			);
			expect(fetch).not.toHaveBeenCalled();
			UIMaster.instance.sendUITap('cancel');
			await vi.waitFor(() => expect(container.querySelector('app-mainmenu')).not.toBeNull());

			const close = vi.fn();
			vi.stubGlobal(
				'RTCPeerConnection',
				class {
					createDataChannel() {}
					close = close;
				}
			);
			nav.toOnline();
			await vi.waitFor(
				() =>
					expect(container.querySelector('app-alert')?.textContent ?? '').toContain(
						'The online service is not available'
					),
				{ timeout: 2500 }
			);
			expect(close).toHaveBeenCalledOnce();
			expect(fetch).toHaveBeenCalledOnce();
			UIMaster.instance.sendUITap('cancel');
			await vi.waitFor(() => expect(container.querySelector('app-alert')).toBeNull());
			expect(container.querySelector('app-online')?.textContent).toContain('Manual connection');
			expect(container.querySelector('app-online')?.textContent).toContain('Try again');

			fetch
				.mockResolvedValueOnce(Response.json({ ok: true }))
				.mockResolvedValueOnce(Response.json({ id: 'ad058890-4b1c-4a19-aa31-b682e075f825' }));
			container.querySelector('app-btn[name="retry"]')?.dispatchEvent(new Event('callback'));
			await vi.waitFor(() =>
				expect(container.querySelector('app-online')?.textContent).toContain('Could not load the room list')
			);
			expect(container.querySelector('app-online')?.textContent).not.toContain('No rooms are open');
		} finally {
			Reflect.deleteProperty(navigator, 'locks');
			vi.unstubAllGlobals();
		}
	});
});
