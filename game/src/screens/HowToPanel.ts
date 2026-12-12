// How to play: the controls of one controller, drawn as that device's own glyphs, and what the
// terrain, tools and items do.
import { register, html, renderKeyText, glyphCtxForPlayer } from 'domgameui';
import { NO, YES, type Input } from 'controlwrap';
import { sfx } from '../audio/sfx';
import { t } from '../i18n';
import { ITEMS, Item } from '../game/items';
import { PANEL_STYLE } from './panelStyle';
import { AnimPanel } from './transitions';
import '../components';

const GEAR = [
	Item.triple,
	Item.burst,
	Item.heavy,
	Item.beam,
	Item.bomb,
	Item.axe,
	Item.hammer,
	Item.drill,
	Item.claw,
	Item.float,
	Item.turbo,
];
const SUPPLIES = [Item.coin, Item.heart, Item.battery, Item.supply, Item.regenUp, Item.mpUp, Item.hpUp];

export class HowToPanel extends AnimPanel {
	static readonly tag = 'app-howto';
	static suspendOnExit = false;
	controllerIndex = 0;

	connectedCallback(): void {
		this.style.cssText = PANEL_STYLE;
		super.connectedCallback();
	}

	private done = () => {
		sfx('back');
		void this.close();
	};

	captureInput(ip: Input): boolean {
		if (NO(ip) || YES(ip)) {
			this.done();
			return true;
		}
		return super.captureInput(ip);
	}

	private controls(): string[] {
		const ctx = glyphCtxForPlayer(this.controllerIndex);
		if (!ctx.keyboard) {
			return [
				t('%l_all% Move'),
				t('%r_all% Aim and fire'),
				t('%turnL% %turnR% Turn the turret, %fire% fire'),
				t('%swap% Next weapon'),
			];
		}
		const lines = [t('%up% %left% %down% %right% Move')];
		if (ctx.mapping?.aimUp) lines.push(t('%aimUp% %aimLeft% %aimDown% %aimRight% Aim and fire'));
		lines.push(t('%turnL% %turnR% Turn the turret, %fire% fire'), t('%swap% Next weapon'));
		return lines;
	}

	private row(emoji: string, text: string) {
		return html`<div class="flex items-baseline gap-2">
			<span class="w-7 text-center">${emoji}</span><span>${text}</span>
		</div>`;
	}

	render() {
		const ctx = glyphCtxForPlayer(this.controllerIndex);
		return html`<div class="w-[76rem] text-[0.95rem] leading-snug">
			<h2 class="mb-2 text-center text-[1.8rem] font-black">${t('How to play')}</h2>
			<p class="mb-3 text-center text-white/80">
				${t(
					'Be the last tank rolling. Every cell holds something: break the terrain, grab what is inside, and spend your coins at the shop stalls by driving onto them.'
				)}
			</p>
			<div class="grid grid-cols-3 gap-x-8">
				<div>
					<h3 class="mb-1 font-bold text-accent">${t('Controls')}</h3>
					<div class="flex flex-col gap-1 text-[1.1rem]">
						${this.controls().map((line) => html`<div>${renderKeyText(line, ctx)}</div>`)}
					</div>
					<h3 class="mb-1 mt-3 font-bold text-accent">${t('Supplies')}</h3>
					${SUPPLIES.map((item) => this.row(ITEMS[item]!.emoji, t(ITEMS[item]!.help)))}
					<p class="mt-2 text-white/70">
						${t('Special supply stands in for HP or energy once either runs out. A tank is destroyed when HP and supply are both gone.')}
					</p>
				</div>
				<div>
					<h3 class="mb-1 font-bold text-accent">${t('Terrain')}</h3>
					${this.row('🌳', t('Tree — a few shells, or one swing of the axe.'))}
					${this.row('🧱', t('Brick wall — many shells, or one swing of the hammer.'))}
					${this.row('🪨', t('Rock — shells bounce off. Drill it, or lift it with the claw.'))}
					${this.row('🌊', t('Water — only floats cross it. Shots fly over.'))}
					${this.row('🧊', t('Ice — no grip: a tank on it cannot stop.'))}
					${this.row('🌋', t('Lava — stay too long and the tank catches fire. Water puts it out.'))}
					${this.row('⏩', t('Conveyor — carries a tank the way the arrows point.'))}
					${this.row('🚃', t('Rails — pay the fare at a station to ride to the other end. The cart runs over any tank on the track.'))}
					${this.row('🌀', t('Teleporter — drive in, come out at its twin.'))}
				</div>
				<div>
					<h3 class="mb-1 font-bold text-accent">${t('Weapons, tools and wheels')}</h3>
					${this.row('🔹', t('Cannon — weak shells. Every shot costs energy, which comes back with time.'))}
					${GEAR.map((item) => this.row(ITEMS[item]!.emoji, `${t(ITEMS[item]!.name)} — ${t(ITEMS[item]!.help)}`))}
					<p class="mt-2 text-white/70">
						${t('Tools are weapons too: swing them at a tank that gets close.')}
					</p>
				</div>
			</div>
			<div class="mt-3 flex justify-center">
				<app-btn name="ok" class="block w-[14rem] text-[1.3rem]" @callback=${this.done}>${t('OK')}</app-btn>
			</div>
		</div>`;
	}
}
register(HowToPanel);
