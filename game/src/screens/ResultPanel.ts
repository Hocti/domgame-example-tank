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
import { outcomeOf, seatLabel, stageCoins } from './labels';
import { PANEL_STYLE } from './panelStyle';
import { AnimPanel } from './transitions';
import '../components';

export class ResultPanel extends AnimPanel {
	static readonly tag = 'app-result';
	static suspendOnExit = false;
	config!: MatchConfig;
	state!: TanksState;
	/** A networked match: the way on is back to the room, where the host starts the next one. */
	online = false;

	connectedCallback(): void {
		this.style.cssText = PANEL_STYLE;
		const stage = this.config.stage;
		if (stage !== undefined && this.won()) {
			const { cleared, carry } = settings.get().campaign;
			const kept = [...carry];
			for (let k = 0; k <= stage; k++) kept[k] ??= 0;
			kept[stage] = Math.max(kept[stage]!, this.state.tanks[0]!.money);
			settings.set({ campaign: { cleared: Math.max(cleared, stage + 1), carry: kept } });
		}
		sfx(outcomeOf(this.config, this.state).good ? 'win' : 'lose');
		super.connectedCallback();
	}

	private won(): boolean {
		return this.state.winner === this.config.players[0]!.team;
	}

	private again = () => nav.toGame({ ...this.config, seed: randomSeed() });

	private next = () => nav.toGame(campaignConfig(this.config.stage! + 1, stageCoins(this.config.stage! + 1)));

	private backLabel(): string {
		const from = nav.matchOrigin().kind;
		return from === 'versus' ? t('Change setup') : from === 'editor' ? t('Back to the editor') : t('Stage select');
	}

	render() {
		const stage = this.config.stage;
		const hasNext = stage !== undefined && this.won() && stage + 1 < STAGES.length;
		const allClear = stage !== undefined && this.won() && stage + 1 === STAGES.length;
		const o = outcomeOf(this.config, this.state);
		const best = Math.max(...this.state.tanks.map((k) => k.kills));
		return html`<div class="w-[34rem] text-center">
			<div class="text-[4.5rem] leading-none">${o.emoji}</div>
			<h2
				class="mb-2 text-[3.6rem] font-black uppercase leading-tight tracking-[0.05em]"
				style="color:${o.color};text-shadow:0 0 28px ${o.color}"
			>
				${o.text}
			</h2>
			${allClear ? html`<p class="mb-2 text-[1.2rem] text-accent">${t('You cleared the whole campaign!')}</p>` : ''}
			<div class="my-5 flex flex-col gap-1 text-[1.1rem]">
				${this.config.players.map(
					(p, i) =>
						html`<div
							class="flex justify-between rounded px-4 py-1.5 ${p.team === this.state.winner ? 'bg-accent/20 ring-2 ring-accent' : 'bg-white/5'}"
						>
							<span class="font-bold" style="color:${seatCss(p.color)}"
								>${p.team === this.state.winner ? '🏆 ' : ''}${seatLabel(this.config, i)}</span
							>
							<span
								>${this.state.tanks[i]!.kills === best && best > 0 ? '⭐ ' : ''}💥
								${this.state.tanks[i]!.kills} · 🪙 ${this.state.tanks[i]!.money}</span
							>
						</div>`
				)}
			</div>
			${
				this.online
					? html`<app-list class="mx-auto block w-[20rem] text-[1.4rem]">
							<app-btn name="room" @callback=${() => nav.toRoom()}>${t('Back to the room')}</app-btn>
						</app-list>`
					: html`<app-list class="mx-auto block w-[20rem] text-[1.4rem]">
							${hasNext ? html`<app-btn name="next" @callback=${this.next}>${t('Next stage')}</app-btn>` : ''}
							<app-btn name="again" @callback=${this.again}
								>${this.config.solo ? t('Retry') : t('Rematch')}</app-btn
							>
							<app-btn name="back" @callback=${() => nav.toOrigin()}>${this.backLabel()}</app-btn>
							<app-btn name="menu" @callback=${() => nav.toMenu()}>${t('Quit to menu')}</app-btn>
						</app-list>`
			}
		</div>`;
	}
}
register(ResultPanel);
