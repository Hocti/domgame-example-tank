// Everything the level editor does that is not drawing: test, rename, resize, choose the
// enemies, scatter loot, delete, leave.
import { AlertPanel, register, html } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { randomSeed } from 'utils/rng';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { nav } from '../app';
import { TextPrompt } from '../components/TextPrompt';
import { LEVEL_SIZES, resizeLevel, scatterLoot } from '../game/levels';
import { FOE_PRESETS } from '../game/maps';
import { levelConfig } from '../game/matchSetup';
import { deleteLevel } from '../store/levels';
import type { EditorScreen } from './EditorScreen';
import { PANEL_STYLE } from './panelStyle';
import { AnimPanel } from './transitions';
import '../components';

const sizeLabel = ([w, h]: readonly [number, number]): string => `${w}×${h}`;

export class EditorMenu extends AnimPanel {
	static readonly tag = 'app-editor-menu';
	static suspendOnExit = false;
	editor!: EditorScreen;

	connectedCallback(): void {
		this.style.cssText = PANEL_STYLE;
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
		nav.toGame(levelConfig(level), { kind: 'editor', levelId: level.id });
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

	private scatter = (): void => {
		scatterLoot(this.editor.level, randomSeed());
		this.editor.changed();
		sfx('pickup');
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
		return html`<div class="w-[34rem]">
			<h2 class="mb-4 truncate text-center text-[1.8rem] font-black">${level.name}</h2>
			<app-list class="block text-[1.2rem]">
				<app-btn name="draw" @callback=${this.back}>${t('Back to drawing')}</app-btn>
				<app-btn
					name="test"
					help=${t2('Play the level against its enemies, then come back here.')}
					@callback=${this.test}
					>▶ ${t('Test play')}</app-btn
				>
				<app-btn name="rename" help=${t2('Needs a keyboard.')} @callback=${this.rename}>${t('Rename')}</app-btn>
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
				<app-btn
					name="scatter"
					help=${t2('Puts coins and power-ups in every cell that holds nothing, the way a generated arena has them.')}
					@callback=${this.scatter}
					>${t('Fill the empty cells with loot')}</app-btn
				>
				<app-btn name="delete" @callback=${this.removeLevel}>🗑 ${t('Delete this level')}</app-btn>
				<app-btn name="done" help=${t2('Everything is already saved.')} @callback=${() => nav.toLevels()}
					>${t('Done')}</app-btn
				>
			</app-list>
		</div>`;
	}
}
register(EditorMenu);
