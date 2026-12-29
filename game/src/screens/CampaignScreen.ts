// Stage select, in two tabs: the campaign, and the levels drawn on this machine. The tabs are
// buttons a pad reaches like any other; the shoulder buttons (Tab on a keyboard) switch too.
import { register, html } from 'domgameui';
import { L1R1, NO, type Input } from 'controlwrap';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { icon } from '../icons';
import { nav } from '../app';
import { isMobileDevice } from 'platform_env';
import { bossHold, playAsBoss } from '../cheats';
import { levelRules } from '../game/levels';
import { campaignConfig, levelConfig } from '../game/matchSetup';
import { campaignStages, stageKind } from '../game/stages';
import { SOLO_CONTROLLER } from '../game/types';
import { myLevels } from '../store/levels';
import { settings } from '../store/settings';
import { stageCoins, stageStarts } from '../store/campaign';
import { ChoicePanel } from './ChoicePanel';
import { AnimScreen } from './transitions';
import '../components';

const TABS = [t2('Campaign'), t2('My levels')];

export class CampaignScreen extends AnimScreen {
	static readonly tag = 'app-campaign';
	static suspendOnExit = false;
	tab = 0;
	/** A stage has been started: the tap that ends a long hold must not start it again. */
	private started = false;

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			nav.toMenu();
			return true;
		}
		const step = L1R1(ip);
		if (step) {
			this.turn(this.tab + step);
			return true;
		}
		return super.captureInput(ip);
	}

	/** The cursor starts on the tab that is open, so the highlighted tab is the list on show. */
	async enterAni(): Promise<void> {
		await super.enterAni();
		const tabs = this.querySelector('app-hori') as unknown as { setCursor(child: Element, active: boolean): void };
		const tab = this.querySelector(`app-btn[name=tab-${this.tab}]`);
		if (tab) tabs.setCursor(tab, true);
	}

	private turn(tab: number): void {
		const next = (tab + TABS.length) % TABS.length;
		if (next === this.tab) return;
		sfx('select');
		// A fresh screen, so the cursor is seated on the new list rather than on a row that is gone.
		nav.toCampaign(next);
	}

	/** Several players at this machine play the stages together. A phone has one seat (root AGENTS.md 26). */
	private coop(): boolean {
		return settings.get().campaign.coop && !isMobileDevice();
	}

	private toggleCoop = (): void => {
		sfx('select');
		settings.set({ campaign: { coop: !settings.get().campaign.coop } });
		this.requestUpdate();
	};

	private async options(i: number): Promise<void> {
		const { cleared } = settings.get().campaign;
		if (this.started || i > cleared) return;
		const choices = [
			{ name: 'start', label: t('Start now') },
			{ name: 'shop', label: t('Visit shop first') },
		];
		if (cleared >= 10) choices.push({ name: 'boss', label: t('Play as the giant tank') });
		const choice = await ChoicePanel.ask(t('Stage {{n}}', { n: i + 1 }), choices);
		if (!choice || !this.isConnected || (choice === 'boss' && settings.get().campaign.cleared < 10)) return;
		this.play(i, choice === 'boss', choice === 'shop');
	}

	private play(i: number, asBoss: boolean, shop = false): void {
		if (this.started || i > settings.get().campaign.cleared) return;
		this.started = true;
		if (this.coop()) nav.toCoopJoin({ stage: i, asBoss, shop });
		else if (shop) nav.toShop({ stage: i, seats: [SOLO_CONTROLLER] });
		else
			nav.toGame(campaignConfig(i, [SOLO_CONTROLLER], stageStarts(i), settings.get().difficulty, asBoss), {
				kind: 'campaign',
			});
	}

	private renderStages() {
		const cleared = settings.get().campaign.cleared;
		return campaignStages().map((stage, i) => {
			const kind = stageKind(stage);
			const note = stage.meta?.note;
			const hold = bossHold(() => {
				if (i <= cleared) this.play(i, true);
			});
			return html`<app-btn
				name=${`stage-${i}`}
				class="relative block touch-none select-none [-webkit-touch-callout:none]"
				?lock=${i > cleared}
				lockhelp=${t2('Beat the stage before it first.')}
				help=${
					kind.robot
						? t2(
								'The giant robot has 7,000 HP. Destroy its hands to disable their attacks. Its exposed chest takes triple damage during the eye sweep and stomp.'
							)
						: kind.bosses > 1
							? t2(
									'Three bosses at once, one from each corner. Do not let them pin you down between them.'
								)
							: kind.bosses
								? t2(
										'The boss, alone: three cells across and slow to turn. Its back is its weak point — get behind it.'
									)
								: note ||
									(levelRules(stage).win === 'targets'
										? t2('Destroy the marked enemies. The others keep coming back.')
										: t2(
												'Destroy every enemy tank in time. What you finish with — coins, gear, HP — goes with you to the next stage.'
											))
				}
				.onContext=${() => void this.options(i)}
				.contextByInfo=${true}
				.contextByTouch=${true}
				.pointerHold=${hold}
				@callback=${() => this.play(i, playAsBoss())}
			>
				<span
					class="boss-hold pointer-events-none absolute inset-x-3 bottom-1 h-1 origin-left rounded bg-red-500"
					style="transform:scaleX(0)"
				></span>
				<span class="flex w-[38rem] items-center justify-between gap-6">
					<span>${t('Stage {{n}}', { n: i + 1 })}</span>
					<span class="flex-1 text-left opacity-80">${t(stage.name)} · ${stage.w}×${stage.h}</span>
					<span
						>${kind.bosses ? html`${icon('ui-boss')}×${kind.bosses}` : html`${icon('ui-enemy')}×${stage.foes.length}`}</span
					>
					<span class="w-16 text-right">${stageCoins(i) ? html`${icon('i-coin')}${stageCoins(i)}` : ''}</span>
					<span class="w-8">${i < cleared ? icon('ui-check') : i > cleared ? icon('ui-lock') : ''}</span>
				</span>
			</app-btn>`;
		});
	}

	private renderLevels() {
		const levels = myLevels();
		return html`${levels.map(
				(level, i) =>
					html`<app-btn
						name=${`level-${i}`}
						help=${t2('Play this level against its own enemies.')}
						@callback=${() => nav.toGame(levelConfig(level, settings.get().difficulty), { kind: 'levels' })}
					>
						<span class="flex w-[38rem] items-center justify-between gap-6">
							<span class="flex-1 truncate text-left">${level.name}</span>
							<span class="opacity-80">${level.w}×${level.h}</span>
							<span>${icon('ui-enemy')}×${level.foes.length}</span>
						</span>
					</app-btn>`
			)}
			${levels.length ? '' : html`<p class="py-6 text-center text-white/70">${t('No levels yet. Draw one in the level editor.')}</p>`}
			<app-btn name="editor" help=${t2('Draw your own levels.')} @callback=${() => nav.toLevels()}
				>${t('Level editor')}</app-btn
			>`;
	}

	render() {
		const compact = this.tab === 0 ? campaignStages().length > 7 : myLevels().length > 6;
		return html`<div
			class="absolute inset-0 flex flex-col items-center justify-center ${compact ? 'gap-1 pb-28' : 'gap-4 pb-20'}"
		>
			<h2 class="${compact ? 'text-[2rem]' : 'text-[2.4rem]'} font-black">${t('Stage select')}</h2>
			<app-list class="block w-[44rem] ${compact ? 'text-[1rem]' : 'text-[1.3rem]'}">
				<app-hori class="tank-tab-row block" role="tablist">
					${TABS.map(
						(name, k) =>
							html`<app-btn
								name=${`tab-${k}`}
								aria-selected=${String(k === this.tab)}
								class="block flex-1"
								@callback=${() => this.turn(k)}
								>${t(name)}</app-btn
							>`
					)}
				</app-hori>
				<div class="tank-tab-content" role="tabpanel">
					${
					this.tab === 0 && !isMobileDevice()
						? html`<app-btn
								name="coop"
								class="block flex-1"
								help=${t2('Play the stages alone, or together at this machine: up to four players, each on their own controller.')}
								@callback=${this.toggleCoop}
								>${icon('o-tank')}
								${this.coop() ? t('Players: together') : t('Players: alone')}</app-btn
							>`
						: ''
				}
					${this.tab === 0 ? this.renderStages() : this.renderLevels()}
				</div>
				<app-btn name="back" @callback=${() => nav.toMenu()}>${t('Back')}</app-btn>
			</app-list>
		</div>`;
	}
}
register(CampaignScreen);
