// Everything the level editor does that is not drawing: test, rename, resize, choose the
// versus CPU behaviour and the level's rules, scatter loot, delete, leave.
import { AlertPanel, register, html } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { randomSeed } from 'utils/rng';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { icon } from '../icons';
import { nav } from '../app';
import { TextPrompt } from '../components/TextPrompt';
import { LEVEL_SIZES, STARTING_COINS, levelOptions, resizeLevel, scatterLoot, type LevelOptions } from '../game/levels';
import { levelConfig, levelVersusTestConfig } from '../game/matchSetup';
import { deleteLevel } from '../store/levels';
import { exportLevel, importLevel } from '../levelFile';
import type { EditorScreen } from './EditorScreen';
import { SCROLL_PANEL_STYLE } from './panelStyle';
import { AnimPanel } from './transitions';
import { settings } from '../store/settings';
import '../components';

const sizeLabel = ([w, h]: readonly [number, number]): string => `${w}×${h}`;

export class EditorMenu extends AnimPanel {
	static readonly tag = 'app-editor-menu';
	static suspendOnExit = false;
	editor!: EditorScreen;

	connectedCallback(): void {
		this.style.cssText = SCROLL_PANEL_STYLE;
		super.connectedCallback();
	}

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			this.back();
			return true;
		}
		return super.captureInput(ip);
	}

	private back = (): void => {
		sfx('back');
		void this.close();
	};

	private chosen(name: string): string {
		return (this.querySelector(`app-select[name=${name}]`) as unknown as { value: string }).value;
	}

	private test = (): void => {
		const level = this.editor.level;
		nav.toGame(levelConfig(level, settings.get().difficulty), { kind: 'editor', levelId: level.id });
	};

	private testVersus = (): void => {
		const level = this.editor.level;
		nav.toGame(levelVersusTestConfig(level), { kind: 'editor', levelId: level.id });
	};

	private rename = (): void => {
		void TextPrompt.ask({ heading: t('Name of the level'), value: this.editor.level.name, maxLength: 24 }).then(
			(name) => {
				if (!name) return;
				this.editor.level.name = name;
				this.editor.changed();
				this.requestUpdate();
			}
		);
	};

	private onSize = (): void => {
		const size = LEVEL_SIZES.find((s) => sizeLabel(s) === this.chosen('size'));
		if (size) resizeLevel(this.editor.level, size);
		this.editor.changed();
	};

	private setOption(change: Partial<LevelOptions>): void {
		const level = this.editor.level;
		level.options = { ...levelOptions(level), ...change };
		this.editor.changed();
	}

	private onFoeMode = (): void => this.setOption({ versusSandbag: this.chosen('foe-mode') === t('Sandbags') });
	private onArmory = (event: CustomEvent<boolean>): void => {
		this.setOption({ armory: event.detail });
		this.requestUpdate();
	};
	private onCoins = (): void => this.setOption({ coins: Number(this.chosen('coins')) });

	private scatter = (): void => {
		scatterLoot(this.editor.level, randomSeed());
		this.editor.changed();
		sfx('pickup');
	};

	private clearItems = async (): Promise<void> => {
		if (!await AlertPanel.confirm(html`${t('Clear every item from this level?')}`).catch(() => false)) return;
		this.editor.level.items.fill('');
		this.editor.changed();
	};

	/** A file of this level, in the shape a campaign stage file has: hand-edit it, or ship it as a stage. */
	private exportFile = (): void => {
		const name = exportLevel(this.editor.level);
		sfx('pickup');
		void AlertPanel.alert(html`${t('Saved as {{name}}. The same text is on the clipboard.', { name })}`).catch(
			() => {}
		);
	};

	/** A level file replaces what is drawn here; the level keeps its place on the shelf. */
	private importFile = (): void => {
		importLevel().then(
			(read) => {
				if (!read) return;
				const level = this.editor.level;
				this.editor.level = structuredClone({ ...read, id: level.id });
				this.editor.changed();
				this.requestUpdate();
				sfx('pickup');
			},
			(e: unknown) =>
				void AlertPanel.alert(html`${t('That file is not a level.')}<br />${(e as Error).message}`).catch(
					() => {}
				)
		);
	};

	private removeLevel = (): void => {
		AlertPanel.confirm(html`${t('Delete this level for good?')}`).then(
			(ok) => {
				if (!ok) return;
				deleteLevel(this.editor.level.id);
				nav.toLevels();
			},
			() => {}
		);
	};

	render() {
		const level = this.editor.level;
		const rules = levelOptions(level);
		return html`<div class="flex h-full w-[34rem] max-w-[86vw] flex-col">
			<h2 class="mb-4 flex-none truncate text-center text-[1.8rem] font-black">${level.name}</h2>
			<div class="min-h-0 flex-1 text-[1.2rem]">
				<app-scroll>
					<app-btn
						name="test"
						help=${t2('Test the campaign version of this level, then return to drawing.')}
						@callback=${this.test}
						>▶ ${t('Test campaign')}</app-btn
					>
					<app-btn name="test-versus" @callback=${this.testVersus}>▶ ${t('Test versus')}</app-btn>
					<app-btn name="rename" help=${t2('Needs a keyboard.')} @callback=${this.rename}
						>${t('Rename')}</app-btn
					>
					<app-select
						name="size"
						options=${LEVEL_SIZES.map(sizeLabel).join(',')}
						value=${sizeLabel([level.w, level.h])}
						help=${t2('A smaller size cuts off what no longer fits.')}
						@callback=${this.onSize}
						>${t('Size')}</app-select
					>
					<app-select
						name="foe-mode"
						options=${[t('Fight'), t('Sandbags')].join(',')}
						value=${rules.versusSandbag ? t('Sandbags') : t('Fight')}
						help=${t2('Versus CPU seats can fight or stand still as sandbags. Campaign enemies are set on the map.')}
						@callback=${this.onFoeMode}
						>${t('Versus CPU behaviour')}</app-select
					>
					<app-select
						name="versus-teams"
						options=${[t('Free-for-all'), t('2 vs 2')].join(',')}
						value=${rules.versusTeams === 2 ? t('2 vs 2') : t('Free-for-all')}
						help=${t2('The versus test seats use these teams. Map enemies are hostile to every seat.')}
						@callback=${() => this.setOption({ versusTeams: this.chosen('versus-teams') === t('2 vs 2') ? 2 : 0 })}
						>${t('Versus test teams')}</app-select
					>
					<app-select name="test-cpus" options="0,1,2,3" value=${String(rules.testCpus)}
						@callback=${() => this.setOption({ testCpus: Number(this.chosen('test-cpus')) })}>
						${t('CPU players in versus test')}
					</app-select>
					<app-toggle
						name="armory"
						?checked=${rules.armory}
						help=${t2('The pause menu hands out any weapon, special weapon or tyre.')}
						@callback=${this.onArmory}
						>${t('Armory in the pause menu')}</app-toggle
					>
					<app-select
						adjust
						name="coins"
						options=${STARTING_COINS.join(',')}
						value=${String(rules.coins)}
						help=${t2('Coins the player starts with, to try the shops.')}
						@callback=${this.onCoins}
						>${t('Starting coins')}</app-select
					>
					<app-btn
						name="scatter"
						help=${t2('Puts coins and power-ups in every cell that holds nothing, the way a generated arena has them.')}
						@callback=${this.scatter}
						>${t('Fill the empty cells with loot')}</app-btn
					>
					<app-btn name="clear-items" danger @callback=${this.clearItems}>${t('Clear all items')}</app-btn>
					<app-btn
						name="export"
						help=${t2('Save the level as a JSON file, the same shape as a campaign stage: edit it by hand, or put it in assets/stages.')}
						@callback=${this.exportFile}
						>${t('Export JSON')}</app-btn
					>
					<app-btn
						name="import"
						help=${t2('Replace this level with one from a JSON file.')}
						@callback=${this.importFile}
						>${t('Import JSON')}</app-btn
					>
					<app-btn name="delete" danger @callback=${this.removeLevel}
						>${icon('ui-trash')} ${t('Delete this level')}</app-btn
					>
				</app-scroll>
			</div>
			<app-hori stretch class="mt-1 block shrink-0"><app-btn name="draw" @callback=${this.back}>${t('Back to drawing')}</app-btn><app-btn name="done" help=${t2('Everything is already saved.')} @callback=${() => nav.toLevels()}
						>${t('Done')}</app-btn
					></app-hori>
		</div>`;
	}
}
register(EditorMenu);
