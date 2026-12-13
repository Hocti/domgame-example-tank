// The level editor's front door: the levels drawn on this machine, and a button for a new one.
import { register, html } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { t, t2 } from '../i18n';
import { icon } from '../icons';
import { nav } from '../app';
import { myLevels, newLevel } from '../store/levels';
import { AnimScreen } from './transitions';
import '../components';

/** As many as the list shows without scrolling. */
export const MAX_LEVELS = 12;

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
				<app-btn name="back" @callback=${() => nav.toMenu()}>${t('Back')}</app-btn>
			</app-list>
		</div>`;
	}
}
register(LevelsScreen);
