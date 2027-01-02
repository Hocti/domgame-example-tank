// The end of a match: who won, what each tank fought with, and where to go next.
import { register, html } from 'domgameui';
import { randomSeed } from 'utils/rng';
import { sfx } from '../audio/sfx';
import { t } from '../i18n';
import { icon } from '../icons';
import { nav } from '../app';
import { campaignStages } from '../game/stages';
import { playAsBoss } from '../cheats';
import { campaignConfig } from '../game/matchSetup';
import { TIRES, WEAPONS } from '../game/items';
import { seatCss } from '../game/palette';
import { teamScores } from '../game/score';
import type { MatchConfig, TanksState } from '../game/types';
import { settings } from '../store/settings';
import { campaignComplete, stageStarts } from '../store/campaign';
import { isTeamVersus, outcomeOf, seatLabel, strengthLabel, teamLabel } from './labels';
import { PANEL_STYLE } from './panelStyle';
import { AnimPanel } from './transitions';
import '../components';
import '../components/ReplayChoice';
import { isHostHere, lobby, roomMatch, replayMatch } from '../net/online';
import { roomNotice } from '../net/roomPanel';

export class ResultPanel extends AnimPanel {
	static readonly tag = 'app-result';
	static suspendOnExit = false;
	config!: MatchConfig;
	state!: TanksState;
	/** A guest suggests the next action. Only the host commits it. */
	online = false;

	private get resultRows() {
		return this.config.players.flatMap((p, i) => this.config.stage !== undefined && p.cpu ? [] : [{ p, i }]);
	}

	connectedCallback(): void {
		// As tall as its rows or its buttons want, whichever is more, and no taller than the screen:
		// past that the rows scroll.
		const stage = this.config.stage;
		const beaten = stage !== undefined && this.won();
		const buttons = this.online ? 4 : beaten && stage + 1 < campaignStages().length ? 4 : 3;
		const body = Math.max(this.resultRows.length * 3.6, buttons * 3.9);
		const lines = beaten && stage + 1 === campaignStages().length ? 11 : 9;
		this.style.cssText = `${PANEL_STYLE};padding:1.5rem;height:clamp(14rem,calc(100% - 3rem),${lines + body}rem);overflow:hidden`;
		sfx(outcomeOf(this.config, this.state).good ? 'win' : 'lose');
		super.connectedCallback();
	}

	private deciding = false;
	private suggest = (event: CustomEvent<{ value: string }>) => {
		const l = lobby(),
			match = roomMatch(l?.room);
		if (!this.online || !match || isHostHere() || event.detail.value === 'leave') return;
		void l?.setSelfData({ suggestion: match.id + '-' + event.detail.value }).catch(() => {});
	};
	private decide = async (event: CustomEvent<string>) => {
		const l = lobby(),
			room = l?.room,
			match = roomMatch(room);
		if (!this.online || !isHostHere() || !l || !room || !match || this.deciding) return;
		if (event.detail === 'room') {
			nav.toRoom();
			return;
		}
		if (event.detail !== 'replay') return;
		this.deciding = true;
		try {
			if (!(await replayMatch())) {
				this.deciding = false;
				roomNotice(t('A player has left. Return to the room to change seats.'));
			}
		} catch {
			this.deciding = false;
			roomNotice(t('Could not start a rematch.'));
		}
	};

	private won(): boolean {
		return this.state.winner === this.config.players[0]!.team;
	}

	private again = () => {
		const { stage, players, difficulty } = this.config;
		if (stage === undefined) return nav.toGame({ ...this.config, seed: randomSeed() });
		const humans = players.filter(p => !p.cpu);
		const seats = humans.map(p => p.controllerIndex);
		const config = campaignConfig(stage, seats, stageStarts(stage, seats.length), difficulty, !!humans[0]!.boss);
		humans.forEach((p, i) => {
			if (p.name) config.players[i]!.name = p.name;
		});
		nav.toGame(config);
	};

	/**
	 * The same players go on: through the shop to the next stage — or, cleared as bosses, straight
	 * into it as bosses again.
	 */
	private next = () => {
		const stage = this.config.stage! + 1;
		const humans = this.config.players.filter((p) => !p.cpu);
		const seats = humans.map((p) => p.controllerIndex);
		const asBoss = (campaignComplete() && playAsBoss()) || humans.some((p) => p.boss);
		if (!asBoss) {
			const kills = this.config.players.flatMap((p, k) => (p.cpu ? [] : [this.state.tanks[k]!.kills]));
			nav.toShop({ stage, seats, kills });
			return;
		}
		const config = campaignConfig(stage, seats, stageStarts(stage), settings.get().difficulty, true);
		humans.forEach((p, k) => {
			if (p.name && config.players[k]) config.players[k]!.name = p.name;
		});
		nav.toGame(config);
	};

	private backLabel(): string {
		const from = nav.matchOrigin().kind;
		return from === 'versus' ? t('Change setup') : from === 'editor' ? t('Back to the editor') : t('Stage select');
	}

	/** The weapon in hand, the special weapon, the bomb and the tyres a tank finished with; a reinforcement that never rolled out has none. */
	private gear(i: number) {
		const tank = this.state.tanks[i]!;
		// A boss is its own arsenal.
		if (this.config.players[i]!.boss) return '';
		if (tank.reserve) return html`<span class="text-white/40">—</span>`;
		const weapon = WEAPONS[tank.weapon]!;
		const tire = TIRES[tank.tire]!;
		const special = tank.special >= 0 ? WEAPONS[tank.special]! : undefined;
		const bomb = tank.bomb >= 0 ? WEAPONS[tank.bomb]! : undefined;
		return html`<span class="text-[0.85rem] text-white/80"
			>${icon(weapon.icon)}
			${t(weapon.name)}${special ? html` · ${icon(special.icon)} ${t(special.name)}` : ''}${
				bomb ? html` · ${icon(bomb.icon)} ${t(bomb.name)}` : ''
			}
			· ${icon(tire.icon)} ${t(tire.name)}</span
		>`;
	}

	render() {
		const stage = this.config.stage;
		const hasNext = stage !== undefined && this.won() && stage + 1 < campaignStages().length;
		const allClear = stage !== undefined && this.won() && stage + 1 === campaignStages().length;
		const o = outcomeOf(this.config, this.state);
		const teams = isTeamVersus(this.config);
		const totals = teams && this.config.score ? teamScores(this.state, this.config) : null;
		const rows = this.resultRows;
		const best = Math.max(...rows.map(({ i }) => this.state.tanks[i]!.kills));
		return html`<div class="flex h-full w-[58rem] max-w-[92vw] flex-col text-center">
			<h2
				class="text-[2.8rem] font-black uppercase leading-tight tracking-[0.05em]"
				style="color:${o.color};text-shadow:0 0 28px ${o.color}"
			>
				${icon(o.icon)} ${o.text}
			</h2>
			${totals ? html`<div class="flex justify-center gap-4 text-amber-300">
				${[...totals].map(([team, points]) => html`<span>${teamLabel(team)} · ${points}</span>`)}
			</div>` : ''}
			${allClear ? html`<p class="text-[1.1rem] text-accent">${t('You cleared the whole campaign!')}</p>` : ''}
			<div class="mt-3 flex min-h-0 flex-1 gap-5">
				<div class="min-h-0 flex-1">
					<app-scroll>
						<div class="flex flex-col gap-1 text-[1.05rem]">
							${rows.map(({ p, i }) => {
								const strength = strengthLabel(p);
								return html`<div
									class="flex items-center justify-between gap-3 rounded px-4 py-1 text-left ${p.team === this.state.winner ? 'bg-accent/20 ring-2 ring-accent' : 'bg-white/5'}"
								>
									<span class="flex min-w-0 flex-col">
										<span class="font-bold" style="color:${seatCss(p.color)}"
											>${p.team === this.state.winner ? html`${icon('ui-trophy')} ` : ''}${seatLabel(this.config, i)}${
												strength
													? html` <span
															class="ml-1 rounded bg-white/15 px-1.5 text-[0.8rem] text-white"
															>${strength}</span
														>`
													: ''
											}</span
										>
										${teams ? html`<span class="text-xs text-white/65">${teamLabel(p.team)}</span>` : ''}
										${this.gear(i)}
									</span>
									<span class="shrink-0"
										>${
											this.config.score
												? html`<b class="text-amber-300"
															>${this.state.crown?.wearer === i ? icon('i-crown') : ''}${icon('ui-star')}
															${this.state.tanks[i]!.score}</b
														>
														· ${icon('ui-kills')} ${this.state.tanks[i]!.kills}`
												: html`${this.state.tanks[i]!.kills === best && best > 0 ? html`${icon('ui-star')} ` : ''}${icon('ui-kills')}
													${this.state.tanks[i]!.kills} · ${icon('i-coin')}
													${this.state.tanks[i]!.money}`
										}</span
									>
								</div>`;
							})}
						</div>
					</app-scroll>
				</div>
				${
					this.online
						? html`<app-list class="block w-[16rem] shrink-0 text-[1.3rem]">
								<app-replay
									name="suggest"
									options=${isHostHere() ? 'replay,room' : 'replay,room,leave'}
									@advisorycursor=${this.suggest}
									@decide=${this.decide}
									@leaveresults=${() => nav.toRoom()}
								></app-replay>
							</app-list>`
						: html`<app-list class="block w-[16rem] shrink-0 text-[1.3rem]">
								${hasNext ? html`<app-btn name="next" @callback=${this.next}>${t('Next stage')}</app-btn>` : ''}
								<app-btn name="again" @callback=${this.again}
									>${this.config.solo ? t('Retry') : t('Rematch')}</app-btn
								>
								<app-btn name="back" @callback=${() => nav.toOrigin()}>${this.backLabel()}</app-btn>
								<app-btn name="menu" @callback=${() => nav.toMenu()}>${t('Quit to menu')}</app-btn>
							</app-list>`
				}
			</div>
		</div>`;
	}
}
register(ResultPanel);
