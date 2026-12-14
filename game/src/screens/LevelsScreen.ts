// The level editor's front door: the levels drawn on this machine, and a button for a new one.
import { register, html } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { t, t2 } from '../i18n';
import { icon } from '../icons';
import { nav } from '../app';
import { campaignStages } from '../game/stages';
import { copyLevel, myLevels, newLevel } from '../store/levels';
import { AnimScreen } from './transitions';
import '../components';

/** As many as the list shows without scrolling. */
export const MAX_LEVELS = 12;

/** The campaign stages as the copy select names them. A select's options hold no comma. */
function stageLabels(): string[] {
	return campaignStages().map((stage, i) => `${t('Stage {{n}}', { n: i + 1 })} ${t(stage.name).replace(/,/g, ' ')}`);
}

export class LevelsScreen extends AnimScreen {
	static readonly tag = 'app-levels';
	static suspendOnExit = false;

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			nav.toMenu();
			return true;
		}
		return super.captureInput(ip);
	}

	private create = () => {
		// The button is locked when the shelf is full, but a mouse can still press it.
		if (myLevels().length < MAX_LEVELS) nav.toEditor(newLevel().id);
	};

	/** The campaign stage the copy button copies, by its place in the select's options. */
	private copyFrom = 0;

	private copy = () => {
		const stage = campaignStages()[this.copyFrom];
		if (stage && myLevels().length < MAX_LEVELS) nav.toEditor(copyLevel(stage).id);
	};

	private onCopyFrom = () => {
		const value = (this.querySelector('app-select[name=copy-from]') as unknown as { value: string }).value;
		this.copyFrom = Math.max(0, stageLabels().indexOf(value));
	};

	render() {
		const levels = myLevels();
		return html`<div class="absolute inset-0 flex flex-col items-center justify-center gap-4 pb-20">
			<h2 class="text-[2.4rem] font-black">${t('Level editor')}</h2>
			<app-list class="block w-[44rem] ${levels.length > 7 ? 'text-[1rem]' : 'text-[1.3rem]'}">
				<app-btn
					name="new"
					?lock=${levels.length >= MAX_LEVELS}
					lockhelp=${t2('The shelf is full. Delete a level to make room.')}
					help=${t2('Start from an empty arena.')}
					@callback=${this.create}
					>${icon('ui-plus')} ${t('New level')}</app-btn
				>
				${levels.map(
					(level, i) =>
						html`<app-btn
							name=${`level-${i}`}
							help=${t2('Open this level to draw on it, test it, rename it or delete it.')}
							@callback=${() => nav.toEditor(level.id)}
						>
							<span class="flex w-[38rem] items-center justify-between gap-6">
								<span class="flex-1 truncate text-left">${icon('ui-pencil')} ${level.name}</span>
								<span class="opacity-80">${level.w}×${level.h}</span>
								<span>${icon('ui-enemy')}×${level.foes.length}</span>
							</span>
						</app-btn>`
				)}
				<app-select
					name="copy-from"
					options=${stageLabels().join(',')}
					value=${stageLabels()[this.copyFrom] ?? ''}
					help=${t2('The campaign stage the button below copies.')}
					@callback=${this.onCopyFrom}
					>${t('Campaign stage')}</app-select
				>
				<app-btn
					name="copy"
					?lock=${levels.length >= MAX_LEVELS}
					lockhelp=${t2('The shelf is full. Delete a level to make room.')}
					help=${t2('A copy of that stage to draw on. Export JSON from its menu writes a stage file.')}
					@callback=${this.copy}
					>${icon('ui-plus')} ${t('Copy that stage')}</app-btn
				>
				<app-btn name="back" @callback=${() => nav.toMenu()}>${t('Back')}</app-btn>
			</app-list>
		</div>`;
	}
}
register(LevelsScreen);
