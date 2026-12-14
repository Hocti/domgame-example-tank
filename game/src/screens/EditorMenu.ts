// Everything the level editor does that is not drawing: test, rename, resize, choose the
// enemies and the level's rules, scatter loot, delete, leave.
import { AlertPanel, register, html } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { randomSeed } from 'utils/rng';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { icon } from '../icons';
import { nav } from '../app';
import { TextPrompt } from '../components/TextPrompt';
import { LEVEL_SIZES, STARTING_COINS, levelOptions, resizeLevel, scatterLoot, type LevelOptions } from '../game/levels';
import { FOE_PRESETS } from '../game/maps';
import { levelConfig } from '../game/matchSetup';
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

	private onFoes = (): void => {
		const preset = FOE_PRESETS.find((p) => t(p.name) === this.chosen('foes'));
		if (preset) this.editor.level.foes = preset.foes.map((f) => ({ ...f }));
		this.editor.changed();
	};

	private setOption(change: Partial<LevelOptions>): void {
		const level = this.editor.level;
		level.options = { ...levelOptions(level), ...change };
		this.editor.changed();
	}

	private onFoeMode = (): void => this.setOption({ sandbag: this.chosen('foe-mode') === t('Sandbags') });
	private onArmory = (): void => this.setOption({ armory: this.chosen('armory') === t('On') });
	private onCoins = (): void => this.setOption({ coins: Number(this.chosen('coins')) });

	private scatter = (): void => {
		scatterLoot(this.editor.level, randomSeed());
		this.editor.changed();
		sfx('pickup');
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
				Object.assign(level, structuredClone({ ...read, id: level.id }));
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
		const foes = JSON.stringify(level.foes);
		const preset = FOE_PRESETS.find((p) => JSON.stringify(p.foes) === foes) ?? FOE_PRESETS[0]!;
		const rules = levelOptions(level);
		return html`<div class="flex h-full w-[34rem] max-w-[86vw] flex-col">
			<h2 class="mb-4 flex-none truncate text-center text-[1.8rem] font-black">${level.name}</h2>
			<div class="min-h-0 flex-1 text-[1.2rem]">
				<app-scroll>
					<app-btn name="draw" @callback=${this.back}>${t('Back to drawing')}</app-btn>
					<app-btn
						name="test"
						help=${t2('Play the level against its enemies, then come back here.')}
						@callback=${this.test}
						>▶ ${t('Test play')}</app-btn
					>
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
						name="foes"
						options=${FOE_PRESETS.map((p) => t(p.name)).join(',')}
						value=${t(preset.name)}
						help=${t2('Who the level is played against in single player. Tougher enemies roll out as the first fall.')}
						@callback=${this.onFoes}
						>${t('Enemies')}</app-select
					>
					<app-select
						name="foe-mode"
						options=${[t('Fight'), t('Sandbags')].join(',')}
						value=${rules.sandbag ? t('Sandbags') : t('Fight')}
						help=${t2('Sandbags never move or shoot and come back at their corner when destroyed: targets for trying weapons. Only the enemies there from the start take part.')}
						@callback=${this.onFoeMode}
						>${t('Enemies act')}</app-select
					>
					<app-select
						name="armory"
						options=${[t('Off'), t('On')].join(',')}
						value=${rules.armory ? t('On') : t('Off')}
						help=${t2('The pause menu hands out any weapon, special weapon or tyre.')}
						@callback=${this.onArmory}
						>${t('Armory in the pause menu')}</app-select
					>
					<app-select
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
					<app-btn name="delete" @callback=${this.removeLevel}
						>${icon('ui-trash')} ${t('Delete this level')}</app-btn
					>
					<app-btn name="done" help=${t2('Everything is already saved.')} @callback=${() => nav.toLevels()}
						>${t('Done')}</app-btn
					>
				</app-scroll>
			</div>
		</div>`;
	}
}
register(EditorMenu);
