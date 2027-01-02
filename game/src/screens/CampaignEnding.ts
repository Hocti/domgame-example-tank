import ani from 'ani-lib';
import { AlertPanel, UIMaster, html, register } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { t } from '../i18n';
import { icon } from '../icons';
import { WEAPONS, TIRES } from '../game/items';
import { campaignStages } from '../game/stages';
import type { MatchConfig, TanksState } from '../game/types';
import { chargeUnlocks, keepGear, recordClear, recordLoss, salvageOptions } from '../store/campaign';
import { ChoicePanel } from './ChoicePanel';
import { seatLabel } from './labels';
import { PANEL_STYLE } from './panelStyle';
import { AnimPanel } from './transitions';

export class CreditsPanel extends AnimPanel {
	static readonly tag = 'app-credits';
	static suspendOnExit = false;
	done = () => {};
	private closing = false;

	connectedCallback(): void {
		this.style.cssText = PANEL_STYLE + ';width:min(40rem,94%);height:min(36rem,92%);overflow:hidden';
		super.connectedCallback();
	}

	override async enterAni(): Promise<void> {
		await super.enterAni();
		const roll = this.querySelector<HTMLElement>('[data-roll]')!;
		ani.start(roll)
			.css({ opacity: 1, y: roll.parentElement!.clientHeight * 0.6 })
			.animate({ y: -roll.offsetHeight }, { duration: 11500, easing: ani.time.linear })
			.do(() => void this.close());
	}

	override async close(): Promise<void> {
		if (this.closing) return;
		this.closing = true;
		ani.stop(this.querySelector<HTMLElement>('[data-roll]')!);
		await super.close();
		this.done();
	}

	captureInput(ip: Input): boolean {
		if (!NO(ip)) return super.captureInput(ip);
		void this.close();
		return true;
	}

	render() {
		const staff = [
			[t('Rendering'), 'PixiJS'],
			[t('Interface'), 'domgameui'],
			[t('Motion'), 'ani-lib'],
			[t('Controls'), 'controlwrap · gamepad_standardizer'],
			[t('Networking'), '@domgame-netkit/netplay'],
			[t('Languages'), 'i18next'],
		];
		return html`<div class="flex h-full flex-col gap-3 text-center">
			<h2 class="text-[2rem] font-black text-accent">
				${icon('ui-trophy')} ${t('You cleared the whole campaign!')}
			</h2>
			<div class="min-h-0 flex-1 overflow-hidden border-y border-white/20">
				<div data-roll style="opacity:0">
					<h3 class="pb-5 text-[1.8rem] font-black tracking-widest">${t('Credits')}</h3>
					${staff.map(
						([role, library]) =>
							html`<div class="pb-6 text-[1.2rem]">
								<p class="text-accent">${role}</p>
								<strong class="text-[1.8rem]">${t('Hocti')}</strong>
								<p class="text-white/70">${library}</p>
							</div>`
					)}
				</div>
			</div>
			<app-btn class="text-[1.3rem]" name="skip" @callback=${() => void this.close()}>${t('Skip')}</app-btn>
		</div>`;
	}
}
register(CreditsPanel);

/** Resolve every seat before exposing Retry, Next or Stage select. */
export async function settleCampaign(config: MatchConfig, state: TanksState): Promise<TanksState> {
	const stage = config.stage!;
	const won = state.winner === config.players[0]!.team;
	const final = stage + 1 === campaignStages().length;
	const before = chargeUnlocks();
	const result = { ...state, tanks: state.tanks.map((tank) => ({ ...tank })) };
	if (!final) {
		for (const [i, player] of config.players.entries()) {
			if (player.cpu || player.boss) continue;
			const tank = result.tanks[i]!;
			for (const slot of ['weapon', 'tire'] as const) {
				const options = salvageOptions(tank, slot);
				if (!options.length) continue;
				let keep = options[0]!.index;
				if (options.length > 1) {
					const total = options.reduce((sum, o) => sum + o.price, 0);
					const title =
						slot === 'weapon'
							? t('Keep one gun and sell the rest')
							: t('Keep one set of tyres and sell the rest');
					const choice = await ChoicePanel.ask(
						`${seatLabel(config, i)} · ${title}`,
						options.map(({ index, price }) => {
							const def = (slot === 'weapon' ? WEAPONS : TIRES)[index]!;
							return {
								name: String(index),
								label: html`${icon(def.icon)} ${t(def.name)} · +${icon('i-coin')}${total - price}`,
							};
						}),
						true
					);
					if (choice === null) return result;
					keep = Number(choice);
				}
				keepGear(tank, slot, keep);
			}
		}
	}
	if (!won) {
		if (!config.players[0]!.boss) {
			recordLoss(
				stage,
				config.players.flatMap((p, i) => (p.cpu ? [] : [{ before: state.tanks[i]!, after: result.tanks[i]! }]))
			);
		}
		return result;
	}
	recordClear(stage, config, result);
	if (final) {
		const panel = document.createElement(CreditsPanel.tag) as CreditsPanel;
		await new Promise<void>((resolve) => {
			panel.done = resolve;
			void UIMaster.instance.showPanel(panel as never);
		});
	}
	if (final || chargeUnlocks() > before) {
		await AlertPanel.alert(
			html`<div class="text-center">
				<h2 class="text-accent">${icon('ui-trophy')} ${t('Unlocked')}</h2>
				<p>${icon(WEAPONS[0]!.icon)} ${t('Level {{n}} cannon', { n: chargeUnlocks() + 1 })}</p>
				${final ? html`<p>${icon('ui-boss')} ${t('Play as the giant tank')}</p>` : ''}
			</div>`
		).catch(() => {});
	}
	return result;
}
