// The shop after a campaign stage is cleared, before the next (owner, 2026-12-14): every player,
// in turn, repairs, buys one of the three items the cleared stage's file names, a permanent
// upgrade (one of each per visit), or sells gear back. Also available from stage select.
// Each sale is saved at once (`saveStageSeats`), so leaving the shop keeps what was bought. The
// rules are `game/shop.ts`.
import { register, html } from 'domgameui';
import { L1R1, NO, type Input } from 'controlwrap';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { icon } from '../icons';
import { nav } from '../app';
import {
	ITEMS,
	Item,
	STARTING_SPECIAL,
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
export type ShopVisit = { stage: number; seats: number[] };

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
	static suspendOnExit = false;
	visit!: ShopVisit;
	/** Whose turn it is at the counter. */
	private who = 0;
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
		const step = L1R1(ip);
		if (step && this.seats.length > 1) {
			this.turn(this.who + step);
			return true;
		}
		return super.captureInput(ip);
	}

	private turn(who: number): void {
		const next = (who + this.seats.length) % this.seats.length;
		if (next === this.who) return;
		sfx('select');
		this.who = next;
		this.requestUpdate();
	}

	private seat(): SavedSeat {
		return this.seats[this.who]!;
	}

	/** Do a sale on the player at the counter, keep it, and say how it went. */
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

	private renderSeat() {
		const seat = this.seat();
		const max = maxHpOf(seat.ups);
		const weapon = WEAPON_KEYS.indexOf(seat.kit.weapon as WeaponKey);
		const special = seat.kit.special ? WEAPON_KEYS.indexOf(seat.kit.special as WeaponKey) : -1;
		const tire = Math.max(0, TIRE_KEYS.indexOf(seat.kit.tire as TireKey));
		const bomb = seat.kit.bomb ? WEAPON_KEYS.indexOf(seat.kit.bomb as WeaponKey) : -1;
		const melee = (seat.kit.melee ?? []).map((key) => WEAPON_KEYS.indexOf(key as WeaponKey)).filter((w) => w >= 0);
		return html`<div class="flex w-[44rem] items-center gap-5 rounded-lg bg-black/45 px-4 py-2 text-[1.2rem]">
			<span class="text-[1.5rem] font-black text-accent">${icon('i-coin')} ${seat.money}</span>
			<span class="flex flex-1 items-center gap-2">
				<span class="font-bold">${t('HP')}</span>
				<span class="relative h-[0.9rem] flex-1 overflow-hidden rounded bg-white/15">
					<span
						class="absolute inset-y-0 left-0 bg-emerald-400"
						style="width:${(100 * seat.hp) / max}%"
					></span>
				</span>
				<span class="tabular-nums">${Math.round(seat.hp)}/${max}</span>
			</span>
			<span class="flex items-center gap-1 text-[1.6rem]">
				${weapon >= 0 ? icon(WEAPONS[weapon]!.icon) : ''}
				${
					special >= 0
						? html`${icon(WEAPONS[special]!.icon)}<span class="text-[0.6em]"
									>${seat.kit.rounds}${special === STARTING_SPECIAL ? ` +${TUNE.POD_STAGE_BONUS}` : ''}</span
								>`
						: ''
				}
				${bomb >= 0 ? icon(WEAPONS[bomb]!.icon) : ''}
				${melee.map((w) => html`<span class="text-[0.7em]">${icon(WEAPONS[w]!.icon)}</span>`)}
				${icon(TIRES[tire]!.icon)}
			</span>
		</div>`;
	}

	private renderItem(item: number, name: string, level?: keyof Ups) {
		const seat = this.seat();
		const def = ITEMS[item]!;
		const why = refusal(seat, item);
		const help = level && PERM_HELP[level] ? t(PERM_HELP[level]!, { n: TUNE.PERM_UP_SCALE }) : def.help;
		return html`<app-btn
			name=${name}
			?lock=${!!why}
			lockhelp=${why || help}
			help=${help}
			@callback=${() => this.deal(buy(seat, item))}
		>
			<span class="flex w-[40rem] items-center gap-4">
				<span class="text-[1.4rem]">${icon(def.icon)}</span>
				<span class="flex-1 text-left">${t(def.name)}</span>
				${level ? html`<span class="text-white/60">${seat.ups[level]}/${TUNE.PERM_UP_MAX}</span>` : ''}
				<span>${icon('i-coin')}${shopPrice(seat, item)}</span>
			</span>
		</app-btn>`;
	}

	render() {
		const { stage } = this.visit;
		const level = campaignStages()[stage];
		if (!level) return html``;
		const seat = this.seat();
		const fix = repairOffer(seat);
		const cleared = campaignStages()[stage - 1];
		const items = cleared ? shopItems(levelRules(cleared).shop) : [];
		return html`<div class="absolute inset-0 flex flex-col items-center gap-2 pb-28 pt-3">
			<h2 class="text-[1.9rem] font-black">${t('Stage {{n}}', { n: stage + 1 })} · ${t('Shop')}</h2>
			${this.renderSeat()}
			<div class="min-h-0 w-[44rem] flex-1">
				<app-scroll
					><app-list class="block text-[1rem]">
						${
							this.seats.length > 1
								? html`<app-hori class="tank-tab-row block text-[1.1rem]" role="tablist">
										${this.seats.map(
											(_, k) =>
												html`<app-btn
													name=${`who-${k}`}
													aria-selected=${String(k === this.who)}
													class="block flex-1"
													@callback=${() => this.turn(k)}
													>${this.whoName(k)}</app-btn
												>`
										)}
									</app-hori>`
								: ''
						}

						<div class=${this.seats.length > 1 ? 'tank-tab-content' : ''}>
							<app-btn
								name="repair"
								?lock=${fix.hp <= 0}
								lockhelp=${seat.hp >= maxHpOf(seat.ups) ? t2('HP is full.') : t2('Not enough coins.')}
								help=${t2('Repair the hull: HP back for coins, as much as you can pay for.')}
								@callback=${() => this.deal(repair(seat))}
							>
								<span class="flex w-[40rem] items-center gap-4">
									<span class="text-[1.4rem]">${icon('i-heart')}</span>
									<span class="flex-1 text-left">${t('Repair')} +${fix.hp} ${t('HP')}</span>
									<span>${icon('i-coin')}${fix.price}</span>
								</span>
							</app-btn>
							${items.length ? html`<div class="px-2 pt-1 text-left text-[0.95rem] text-white/60">${t('For sale')}</div>` : ''}
							${items.map((item, k) => this.renderItem(item, `item-${k}`))}
							<div class="px-2 pt-1 text-left text-[0.95rem] text-white/60">
								${t('Upgrades — for good')}
							</div>
							${SHOP_UPGRADES.map(([item, up]) => this.renderItem(item, `up-${up}`, up))}
							${
							SELL_SLOTS.some((slot) => slotItem(seat, slot) !== Item.none)
								? html`<div class="px-2 pt-1 text-left text-[0.95rem] text-white/60">${t('Sell')}</div>`
								: ''
						}
							${SELL_SLOTS.filter((slot) => slotItem(seat, slot) !== Item.none).map((slot) => {
							const def = ITEMS[slotItem(seat, slot)]!;
							return html`<app-btn
								name=${`sell-${slot}`}
								help=${t2('Sell it back for part of its price.')}
								@callback=${() => this.deal(sell(seat, slot))}
							>
								<span class="flex w-[40rem] items-center gap-4">
									<span class="text-[1.4rem]">${icon(def.icon)}</span>
									<span class="flex-1 text-left">${t('Sell')} ${t(def.name)}</span>
									<span>+${icon('i-coin')}${sellPrice(seat, slot)}</span>
								</span>
							</app-btn>`;
						})}
						</div>
						<app-btn name="start" class="mt-2" @callback=${this.start}
							>${t('Start stage {{n}}', { n: stage + 1 })}</app-btn
						>
						<app-btn name="back" @callback=${this.back}>${t('Stage select')}</app-btn>
					</app-list></app-scroll
				>
			</div>
		</div>`;
	}
}
register(ShopScreen);
