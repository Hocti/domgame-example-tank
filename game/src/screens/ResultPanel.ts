// The end of a match: who won, and where to go next.
import { register, html } from 'domgameui';
import { randomSeed } from 'utils/rng';
import { sfx } from '../audio/sfx';
import { t } from '../i18n';
import { nav } from '../app';
import { STAGES } from '../game/maps';
import { campaignConfig } from '../game/matchSetup';
import { seatCss } from '../game/palette';
import type { MatchConfig, TanksState } from '../game/types';
import { settings } from '../store/settings';
import { seatLabel } from './labels';
import { PANEL_STYLE } from './panelStyle';
import { AnimPanel } from './transitions';
import '../components';

export class ResultPanel extends AnimPanel {
	static readonly tag = 'app-result';
	static suspendOnExit = false;
	config!: MatchConfig;
	state!: TanksState;

	connectedCallback(): void {
		this.style.cssText = PANEL_STYLE;
		const stage = this.config.stage;
		if (stage !== undefined && this.won()) {
			settings.set({ campaign: { cleared: Math.max(settings.get().campaign.cleared, stage + 1) } });
		}
		sfx(stage === undefined || this.won() ? 'win' : 'lose');
		super.connectedCallback();
	}

	private won(): boolean {
		return this.state.winner === this.config.players[0]!.team;
	}

	private headline(): string {
		if (this.config.stage !== undefined) return this.won() ? t('Stage clear!') : t('Defeated');
		const winner = this.config.players.findIndex((p) => p.team === this.state.winner);
		return winner < 0 ? t('Draw') : t('{{who}} wins!', { who: seatLabel(this.config, winner) });
	}

	private again = () => nav.toGame({ ...this.config, seed: randomSeed() });

	private next = () => nav.toGame(campaignConfig(this.config.stage! + 1, this.config.players[0]!.controllerIndex));

	render() {
		const stage = this.config.stage;
		const hasNext = stage !== undefined && this.won() && stage + 1 < STAGES.length;
		const allClear = stage !== undefined && this.won() && stage + 1 === STAGES.length;
		return html`<div class="w-[30rem] text-center">
			<h2 class="mb-2 text-[2.6rem] font-black">${this.headline()}</h2>
			${allClear ? html`<p class="mb-2 text-[1.2rem] text-accent">${t('You cleared the whole campaign!')}</p>` : ''}
			<div class="my-5 flex flex-col gap-1 text-[1.1rem]">
				${this.config.players.map(
					(p, i) =>
						html`<div class="flex justify-between rounded bg-white/5 px-4 py-1.5">
							<span class="font-bold" style="color:${seatCss(p.color)}"
								>${seatLabel(this.config, i)}</span
							>
							<span
								>${this.state.tanks[i]!.alive ? '🏆' : '💀'} · 💥 ${this.state.tanks[i]!.kills} · 🪙
								${this.state.tanks[i]!.money}</span
							>
						</div>`
				)}
			</div>
			<app-list class="inline-flex w-[20rem] flex-col text-[1.4rem]">
				${hasNext ? html`<app-btn name="next" @callback=${this.next}>${t('Next stage')}</app-btn>` : ''}
				<app-btn name="again" @callback=${this.again}
					>${stage === undefined ? t('Rematch') : t('Retry')}</app-btn
				>
				${
					stage === undefined
						? html`<app-btn name="setup" @callback=${() => nav.toVersus()}>${t('Change setup')}</app-btn>`
						: html`<app-btn name="stages" @callback=${() => nav.toCampaign()}
								>${t('Stage select')}</app-btn
							>`
				}
				<app-btn name="menu" @callback=${() => nav.toMenu()}>${t('Quit to menu')}</app-btn>
			</app-list>
		</div>`;
	}
}
register(ResultPanel);
