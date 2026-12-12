import { register, html } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { t, t2 } from '../i18n';
import { nav } from '../app';
import { STAGES, getMap } from '../game/maps';
import { campaignConfig } from '../game/matchSetup';
import { settings } from '../store/settings';
import { AnimScreen } from './transitions';
import '../components';

export class CampaignScreen extends AnimScreen {
	static readonly tag = 'app-campaign';
	static suspendOnExit = false;

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			nav.toMenu();
			return true;
		}
		return super.captureInput(ip);
	}

	render() {
		const cleared = settings.get().campaign.cleared;
		return html`<div class="absolute inset-0 flex flex-col items-center justify-center gap-8">
			<h2 class="text-[3rem] font-black">${t('Campaign')}</h2>
			<app-list class="block w-[44rem] text-[1.4rem]">
				${STAGES.map((stage, i) => {
					const map = getMap(stage.mapId);
					return html`<app-btn
						name=${`stage-${i}`}
						?lock=${i > cleared}
						lockhelp=${t2('Beat the stage before it first.')}
						help=${t2('Destroy every CPU tank to clear the stage.')}
						@callback=${() => nav.toGame(campaignConfig(i, nav.mainController()))}
					>
						<span class="flex w-[38rem] items-center justify-between gap-6">
							<span>${t('Stage {{n}}', { n: i + 1 })}</span>
							<span class="flex-1 text-left opacity-80">${t(map.name)} · ${map.w}×${map.h}</span>
							<span>${'🤖'.repeat(stage.cpus.length)}</span>
							<span class="w-8">${i < cleared ? '✅' : i > cleared ? '🔒' : ''}</span>
						</span>
					</app-btn>`;
				})}
				<app-btn name="back" @callback=${() => nav.toMenu()}>${t('Back')}</app-btn>
			</app-list>
		</div>`;
	}
}
register(CampaignScreen);
