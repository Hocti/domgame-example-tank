// How to play, one page at a time: the controls of one controller (drawn as that device's own
// glyphs), the items, the terrain, the weapons and the tyres. The tabs along the top are buttons
// a pad reaches like any other; the shoulder buttons (Tab on a keyboard) turn the page too.
import { register, html, renderKeyText, glyphCtxForPlayer } from 'domgameui';
import { L1R1, NO, type Input } from 'controlwrap';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { ITEMS, Item, TIRES, WEAPONS } from '../game/items';
import { PANEL_STYLE } from './panelStyle';
import { AnimPanel } from './transitions';
import '../components';

const SUPPLIES = [
	Item.coin,
	Item.cash,
	Item.bag,
	Item.gem,
	Item.heart,
	Item.battery,
	Item.supply,
	Item.regenUp,
	Item.mpUp,
	Item.hpUp,
	Item.cannonUp,
];

type Cursorable = { cursorChild?: unknown; setCursor(child: Element, autoActive: boolean): void };

const PAGES = [t2('Controls'), t2('Items'), t2('Terrain'), t2('Weapons'), t2('Tyres')];

export class HowToPanel extends AnimPanel {
	static readonly tag = 'app-howto';
	static suspendOnExit = false;
	controllerIndex = 0;
	private page = 0;

	connectedCallback(): void {
		this.style.cssText = PANEL_STYLE;
		super.connectedCallback();
	}

	private done = () => {
		sfx('back');
		void this.close();
	};

	private turn(page: number): void {
		const next = (page + PAGES.length) % PAGES.length;
		if (next === this.page) return;
		this.page = next;
		sfx('select');
		this.requestUpdate();
		// A cursor on the tabs follows the page, so the highlighted tab is the page on show.
		const tabs = this.querySelector('app-hori') as unknown as Cursorable | null;
		const list = this.querySelector('app-list') as unknown as Cursorable | null;
		const tab = this.querySelector(`app-btn[name=page-${next}]`);
		if (tabs && tab && list?.cursorChild === (tabs as unknown)) tabs.setCursor(tab, true);
	}

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			this.done();
			return true;
		}
		const step = L1R1(ip);
		if (step) {
			this.turn(this.page + step);
			return true;
		}
		return super.captureInput(ip);
	}

	private controls(): string[] {
		const ctx = glyphCtxForPlayer(this.controllerIndex);
		if (!ctx.keyboard) {
			return [
				t('%l_all% Drive (how depends on the tyres)'),
				t('%r_all% Aim and fire'),
				t('%turnL% %turnR% Turn the turret, %fire% fire'),
				t('%swap% Next weapon'),
				t('%dash% Dash · %gear% Change tyres'),
			];
		}
		const lines = [t('%up% %left% %down% %right% Drive (how depends on the tyres)')];
		if (ctx.mapping?.aimUp) lines.push(t('%aimUp% %aimLeft% %aimDown% %aimRight% Aim and fire'));
		lines.push(
			t('%turnL% %turnR% Turn the turret, %fire% fire'),
			t('%swap% Next weapon'),
			t('%dash% Dash · %gear% Change tyres')
		);
		return lines;
	}

	private row(emoji: string, text: string) {
		return html`<div class="flex items-baseline gap-2">
			<span class="w-7 text-center">${emoji}</span><span>${text}</span>
		</div>`;
	}

	private renderPage() {
		const ctx = glyphCtxForPlayer(this.controllerIndex);
		switch (this.page) {
			case 0:
				return html`<p class="mb-4 text-[1.1rem] text-white/85">
						${t(
							'Be the last tank rolling. Every cell holds something: break the terrain, grab what is inside, and spend your coins in the shops.'
						)}
					</p>
					<div class="flex flex-col gap-2 text-[1.15rem]">
						${this.controls().map((line) => html`<div>${renderKeyText(line, ctx)}</div>`)}
					</div>
					<p class="mt-4 text-white/70">
						${t('On a touch screen: drive with the left stick, aim and fire with the right, tap an icon to change weapon or tyres. With treads the left stick steers: up and down drive, left and right turn — faster the further you push.')}
					</p>`;
			case 1:
				return html`<div class="columns-2 gap-x-8">
						${SUPPLIES.map((item) => html`<div class="break-inside-avoid">${this.row(ITEMS[item]!.emoji, `${t(ITEMS[item]!.name)} — ${t(ITEMS[item]!.help)}`)}</div>`)}
					</div>
					<p class="mt-3 text-white/70">
						${t('Special supply stands in for HP or energy once either runs out. A tank is destroyed when HP and supply are both gone.')}
					</p>`;
			case 2:
				return html`<div class="columns-2 gap-x-8">
					${[
						this.row('🌳', t('Tree — ten cannon shells, or one swing of the axe.')),
						this.row('🧱', t('Brick wall — ten cannon shells, or one swing of the hammer.')),
						this.row('🪨', t('Rock — shells bounce off. Drill through it, or lift it with the claw.')),
						this.row(
							'🪓',
							t(
								'Fire at a block from up close with the right tool in the boot, and the axe, hammer or drill axe swings by itself. Your weapon stays in hand.'
							)
						),
						this.row('▬', t('Black wall — on the line between two cells. Nothing breaks it.')),
						this.row(
							'🏪',
							t('Shop — the door opens only if you can pay the price on the sign. Walking in is buying.')
						),
						this.row('🗼', t('Turret — shoots at every tank, yours included. Destroy it for a reward.')),
						this.row(
							'⚡',
							t('Electric strip — every few seconds it flickers, then hurts whoever is on it.')
						),
						this.row(
							'🟫',
							t(
								'Mud — slows a tank to 40% of its speed; treads keep 80%. The best loot hides in the middle.'
							)
						),
						this.row(
							'🌊',
							t(
								'Water — only the hover skirt crosses it, and it goes on by itself when you drive in. Shots fly over.'
							)
						),
						this.row('🧊', t('Ice — no grip: a tank on it cannot stop.')),
						this.row('🌋', t('Lava — stay too long and the tank catches fire. Water puts it out.')),
						this.row('⏩', t('Conveyor — carries a tank the way the arrows point.')),
						this.row(
							'🚃',
							t(
								'Rails — pay the fare at a station to ride to the other end. The cart runs over any tank on the track.'
							)
						),
						this.row('🌀', t('Teleporter — drive in, come out at its twin.')),
						this.row('🚙', t('Tanks are no wall to each other: drive through, but slowly.')),
					].map((row) => html`<div class="break-inside-avoid">${row}</div>`)}
				</div>`;
			case 3:
				return html`<div class="columns-2 gap-x-8 text-[0.85rem]">
					${WEAPONS.map((w) => html`<div class="break-inside-avoid">${this.row(w.emoji, `${t(w.name)} — ${t(w.help)}`)}</div>`)}
				</div>`;
			default:
				return html`${TIRES.map((r) => this.row(r.emoji, `${t(r.name)} — ${t(r.help)}`))}
					<p class="mt-3 text-white/70">
						${t('Picking up tyres puts them on. Every tyre you have found stays in the boot: change between them at any time.')}
					</p>`;
		}
	}

	render() {
		return html`<div class="w-[62rem] text-[0.95rem] leading-snug">
			<h2 class="mb-2 text-center text-[1.6rem] font-black">${t('How to play')}</h2>
			<app-list class="block">
				<app-hori class="block">
					${PAGES.map(
						(name, k) =>
							html`<app-btn
								name=${`page-${k}`}
								class="block flex-1 text-[1rem] ${k === this.page ? 'underline decoration-accent decoration-4 underline-offset-8' : ''}"
								@callback=${() => this.turn(k)}
								>${t(name)}</app-btn
							>`
					)}
				</app-hori>
				<div class="h-[26rem] overflow-hidden px-1 pt-2">${this.renderPage()}</div>
				<div class="flex justify-center">
					<app-btn name="ok" class="block w-[14rem] text-[1.2rem]" @callback=${this.done}>${t('OK')}</app-btn>
				</div>
			</app-list>
		</div>`;
	}
}
register(HowToPanel);
