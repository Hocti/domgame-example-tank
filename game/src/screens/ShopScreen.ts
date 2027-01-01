import { register, html } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { icon } from '../icons';
import { nav } from '../app';
import {
	ITEMS,
	Item,
	STARTING_SPECIAL,
	isTool,
	TIRES,
	TIRE_KEYS,
	WEAPONS,
	WEAPON_KEYS,
	type TireKey,
	type WeaponKey,
} from '../game/items';
import { levelRules } from '../game/levels';
import { profileName } from './controlProfileMenu';
import { campaignConfig } from '../game/matchSetup';
import { campaignStages } from '../game/stages';
import {
	SHOP_UPGRADES,
	buy,
	maxHpOf,
	refusal,
	repair,
	repairOffer,
	sell,
	sellPrice,
	shopItems,
	shopPrice,
	slotItem,
	type GearSlot,
} from '../game/shop';
import { SOLO_CONTROLLER, type Ups } from '../game/types';
import { TUNE } from '../game/constants';
import { freshSeat, saveStageSeats, stageSeats, stageStarts } from '../store/campaign';
import { settings, type SavedSeat } from '../store/settings';
import { seatName } from './labels';
import { AnimScreen } from './transitions';
import '../components';

/** Where the shop stands: after stage `stage − 1`, before `stage`, for the players on `seats` (controllers, join order). */
export type ShopVisit = { stage: number; seats: number[]; kills?: number[] };

const SELL_SLOTS: readonly GearSlot[] = ['weapon', 'special', 'bomb', 'tire'];

/** What a permanent upgrade does, said in the shop: the item's own help is about one picked up on the field. */
const PERM_HELP: Partial<Record<keyof Ups, string>> = {
	hp: t2('More maximum HP for good: {{n}} times a reinforced hull picked up.'),
	mp: t2('More maximum energy for good: {{n}} times an energy tank picked up.'),
	armor: t2('More maximum armour for good: {{n}} times armour plating picked up.'),
	regen: t2('Energy recovers faster for good: {{n}} times a generator picked up.'),
};

export class ShopScreen extends AnimScreen {
	static readonly tag = 'app-shop';
	static readonly viewport = true;
	static suspendOnExit = false;
	visit!: ShopVisit;
	private seats: SavedSeat[] = [];
	private left = false;

	connectedCallback(): void {
		const saved = stageSeats(this.visit.stage);
		this.seats = this.visit.seats.map((_, k) => saved[k] ?? freshSeat());
		super.connectedCallback();
	}

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			this.back();
			return true;
		}
		return super.captureInput(ip);
	}

	/** Save each purchase immediately, even if the players leave without starting the next stage. */
	private deal(done: boolean): void {
		sfx(done ? 'buy' : 'deny');
		if (done) saveStageSeats(this.visit.stage, this.seats);
		this.requestUpdate();
	}

	private start = (): void => {
		if (this.left) return;
		this.left = true;
		saveStageSeats(this.visit.stage, this.seats);
		const { stage, seats } = this.visit;
		const config = campaignConfig(stage, seats, stageStarts(stage), settings.get().difficulty);
		seats.forEach((controller, k) => {
			if (controller !== SOLO_CONTROLLER && config.players[k]) config.players[k]!.name = profileName(controller);
		});
		nav.toGame(config, { kind: 'campaign' });
	};

	private back = (): void => {
		if (this.left) return;
		this.left = true;
		sfx('back');
		nav.toCampaign();
	};

	private whoName(k: number): string {
		const c = this.visit.seats[k]!;
		const p = t('P{{n}}', { n: k + 1 });
		return c === SOLO_CONTROLLER ? p : `${p} · ${seatName(c)}`;
	}

	private renderGear(seat: SavedSeat) {
		const weapon = WEAPON_KEYS.indexOf(seat.kit.weapon as WeaponKey);
		const special = seat.kit.special ? WEAPON_KEYS.indexOf(seat.kit.special as WeaponKey) : -1;
		const tire = Math.max(0, TIRE_KEYS.indexOf(seat.kit.tire as TireKey));
		const bomb = seat.kit.bomb ? WEAPON_KEYS.indexOf(seat.kit.bomb as WeaponKey) : -1;
		const melee = (seat.kit.melee ?? []).map((key) => WEAPON_KEYS.indexOf(key as WeaponKey)).filter((w) => w >= 0);
		return html`<span class="flex flex-wrap items-center gap-1 text-[1.35rem]">
			${weapon >= 0 ? icon(WEAPONS[weapon]!.icon) : ''}
			${
					special >= 0
						? html`${icon(WEAPONS[special]!.icon)}<span class="text-[0.6em]"
									>${Math.ceil(seat.kit.rounds)}${special === STARTING_SPECIAL ? ` +${TUNE.POD_STAGE_BONUS}` : ''}</span
								>`
						: ''
				}
			${bomb >= 0 ? icon(WEAPONS[bomb]!.icon) : ''}
			${melee.map((w) => html`<span class="text-[0.7em]">${icon(WEAPONS[w]!.icon)}</span>`)}
			${icon(TIRES[tire]!.icon)}
		</span>`;
	}

	private renderItem(seat: SavedSeat, item: number, name: string, level?: keyof Ups) {
		const def = ITEMS[item]!;
		const why = refusal(seat, item);
		const help = level && PERM_HELP[level] ? t(PERM_HELP[level]!, { n: TUNE.PERM_UP_SCALE }) : def.help;
		return html`<app-btn
			name=${name}
			?lock=${!!why}
			lockhelp=${why && (level === 'atk' || level === 'cannon') ? `${t(why)} · ${t(help)}` : why || help}
			help=${help}
			@callback=${() => this.deal(buy(seat, item))}
		>
			<span class="flex flex-wrap items-center gap-x-2">
				<span class="text-[1.4rem]">${icon(def.icon)}</span>
				<span class="flex-1 text-left">${t(def.name)}</span>
				${level ? html`<span class="text-white/60">${seat.ups[level]}/${level === 'cannon' || level === 'atk' ? def.max : TUNE.PERM_UP_MAX}</span>` : ''}
				<span>${icon('i-coin')}${shopPrice(seat, item)}</span>
			</span>
		</app-btn>`;
	}

	private renderOffers(seat: SavedSeat, items: readonly number[]) {
		const fix = repairOffer(seat);
		const sellable = SELL_SLOTS.filter((slot) => slotItem(seat, slot) !== Item.none);
		const tools = items.filter((item) => {
			const weapon = ITEMS[item]!.weapon;
			return weapon !== undefined && isTool(weapon);
		});
		const gear = items.filter((item) => !tools.includes(item) && item !== Item.cannonUp && item !== Item.atkUp);
		return html`<app-list arrow>
			<app-btn
				name="repair"
				?lock=${fix.hp <= 0}
				lockhelp=${seat.hp >= maxHpOf(seat.ups) ? t2('HP is full.') : t2('Not enough coins.')}
				help=${t2('Repair the hull: HP back for coins, as much as you can pay for.')}
				@callback=${() => this.deal(repair(seat))}
			>
				<span class="flex flex-wrap items-center gap-x-2">
					${icon('i-heart')} ${t('Repair')} +${fix.hp} ${t('HP')}
					<span>${icon('i-coin')}${fix.price}</span>
				</span>
			</app-btn>
			${gear.length ? html`<div class="text-white/60">${t('For sale')}</div>` : ''}
			${gear.map((item, k) => this.renderItem(seat, item, `item-${k}`))}
			<div class="text-white/60">${t('Upgrades — for good')}</div>
			${this.renderItem(seat, Item.cannonUp, 'up-cannon', 'cannon')}
			${items.includes(Item.atkUp) ? this.renderItem(seat, Item.atkUp, 'up-atk', 'atk') : ''}
			${tools.map((item) => this.renderItem(seat, item, `tool-${item}`))}
			${SHOP_UPGRADES.map(([item, up]) => this.renderItem(seat, item, `up-${up}`, up))}
			${sellable.length ? html`<div class="text-white/60">${t('Sell')}</div>` : ''}
			${sellable.map((slot) => {
				const def = ITEMS[slotItem(seat, slot)]!;
				return html`<app-btn
					name=${`sell-${slot}`}
					help=${t2('Sell it back for part of its price.')}
					@callback=${() => this.deal(sell(seat, slot))}
				>
					<span class="flex flex-wrap items-center gap-x-2">
						${icon(def.icon)} ${t('Sell')} ${t(def.name)}
						<span>+${icon('i-coin')}${sellPrice(seat, slot)}</span>
					</span>
				</app-btn>`;
			})}
		</app-list>`;
	}

	render() {
		const { stage, kills } = this.visit;
		const solo = this.seats.length === 1;
		const width = `max-width:${solo ? 38 : this.seats.length * 20 + 2}rem`;
		const stages = campaignStages();
		const next = stages[stage];
		if (!next) return html``;
		const cleared = stages[stage - 1];
		const items = cleared ? shopItems(levelRules(cleared).shop) : [];
		return html`<div class="absolute inset-0 flex flex-col items-center justify-center ${solo ? 'tank-shop-solo' : ''} gap-2 pb-32 pt-3">
			<h2 class="text-[1.9rem] font-black">${t('Stage {{n}}', { n: stage + 1 })} · ${t(next.name)} · ${t('Shop')}</h2>
			${next.meta?.note ? html`<p class="w-[90%] max-w-[56rem] text-center text-[1.05rem] text-white/85">${t(next.meta.note)}</p>` : ''}
			<div class="tank-shop-body min-h-0 w-[94%]" style=${width}>
				<app-scroll>
					<app-list class="block text-[1rem]">
						<app-hori>
							<table class="tank-shop-table w-full table-fixed text-left">
								${solo ? '' : html`<thead>
									<tr>
										${this.seats.map((_, k) => html`<th scope="col">${this.whoName(k)}</th>`)}
									</tr>
								</thead>`}
								<tbody>
									<tr>
										${this.seats.map(
										(seat, k) =>
											html`<td>
												<div class="flex flex-wrap items-center gap-x-3 tabular-nums text-[1.15rem]">
													<span class="font-bold text-accent" aria-label=${t('Coins')}
														>${icon('i-coin')} ${seat.money}</span
													>
													<span>${t('HP')} ${Math.round(seat.hp)}/${maxHpOf(seat.ups)}</span>
													${kills ? html`<span aria-label=${t('Kills')}>${icon('ui-kills')} ${kills[k]}</span>` : ''}
													<span class="ml-auto">${this.renderGear(seat)}</span>
												</div>
											</td>`
									)}
									</tr>
									<tr>
										${this.seats.map((seat) => html`<td>${this.renderOffers(seat, items)}</td>`)}
									</tr>
								</tbody>
							</table>
						</app-hori>
					</app-list>
				</app-scroll>
			</div>
			<app-hori stretch .template=${'1fr 1fr'} class="block w-[94%] shrink-0 text-[1.2rem]" style=${width}><app-btn name="start" @callback=${this.start}
							>${t('Start stage {{n}}', { n: stage + 1 })}</app-btn
						>
						<app-btn name="back" @callback=${this.back}>${t('Stage select')}</app-btn></app-hori>
		</div>`;
	}
}
register(ShopScreen);
