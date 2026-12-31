import { register, html, UIMaster } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { t, t2 } from '../i18n';
import { WEAPON_KEYS, WEAPONS, Weapon } from '../game/items';
import { levelRules, type LevelDef } from '../game/levels';
import type { Foe } from '../game/maps';
import { SCROLL_PANEL_STYLE } from './panelStyle';
import { AnimPanel } from './transitions';
import '../components';

const TYPES = [t2('Ordinary tank'), t2('Seasoned tank'), t2('Elite tank'), t2('Boss'), t2('Giant robot')];
const HP = [
	0, 1, 5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000,
	3000, 5000, 10000,
];
const POWER = [0, 10, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000];

export class EditorEnemyPanel extends AnimPanel {
	static readonly tag = 'app-editor-enemy';
	static suspendOnExit = false;

	foe: Foe = { level: 1, hp: 20, after: 0, target: true };
	cell = 0;
	level!: LevelDef;
	save: (foe: Foe) => void = () => {};

	static async edit(foe: Foe | undefined, level: LevelDef, cell: number, save: (foe: Foe) => void): Promise<void> {
		const panel = document.createElement(this.tag) as EditorEnemyPanel;
		panel.level = level;
		panel.cell = cell;
		if (foe)
			panel.foe = {
				...foe,
				target: !foe.respawn && (foe.target ?? levelRules(level).win === 'all'),
			};
		panel.save = save;
		await UIMaster.instance.showPanel(panel as never);
	}

	connectedCallback(): void {
		this.style.cssText = SCROLL_PANEL_STYLE;
		super.connectedCallback();
	}

	captureInput(ip: Input): boolean {
		if (!NO(ip)) return super.captureInput(ip);
		void this.close();
		return true;
	}

	private set(change: Partial<Foe>): void {
		Object.assign(this.foe, change);
		this.requestUpdate();
	}

	private select<T>(
		name: string,
		label: string,
		values: readonly T[],
		current: T,
		format: (value: T) => string,
		update: (value: T) => void,
		help = ''
	) {
		const labels = values.map((value) => format(value).replaceAll(',', ' '));
		return html`<app-select
			name=${name}
			options=${labels.join(',')}
			value=${format(current).replaceAll(',', ' ')}
			help=${help}
			@callback=${(event: Event) => {
				const index = labels.indexOf((event.currentTarget as HTMLElement & { value: string }).value);
				if (index >= 0) update(values[index]!);
			}}
			>${t(label)}</app-select
		>`;
	}

	private number(
		name: string,
		label: string,
		values: readonly number[],
		current: number,
		update: (value: number) => void,
		format: (value: number) => string = String,
		help = ''
	) {
		return this.select(
			name,
			label,
			[...new Set([...values, current])].sort((a, b) => a - b),
			current,
			format,
			update,
			help
		);
	}

	private commit = (): void => {
		const foe = { ...this.foe, respawn: !this.foe.target && this.foe.respawn === true };
		this.save(foe);
		void this.close();
	};

	render() {
		const { foe, level, cell } = this;
		const kind = foe.robot ? 5 : foe.boss ? 4 : foe.level;
		const weapon = WEAPON_KEYS.findIndex((key) => key === (foe.weapon ?? foe.special));
		const power = foe.power === undefined ? -1 : foe.power * 100;
		const delay = foe.delaySec ?? 0;
		const position = { x: (cell % level.w) + 1, y: Math.floor(cell / level.w) + 1 };
		return html`<div class="flex h-full w-[34rem] max-w-[86vw] flex-col">
			<h2 class="mb-4 text-center text-[1.8rem] font-black">${t('Campaign enemy ({{x}}, {{y}})', position)}</h2>
			<div class="min-h-0 flex-1 text-[1.2rem]">
				<app-scroll>
					${this.select(
						'type',
						t2('Enemy type'),
						[1, 2, 3, 4, 5],
						kind,
						(n) => t(TYPES[n - 1]!),
						(n) =>
							this.set({
								level: Math.min(n, 3),
								boss: n >= 4,
								robot: n === 5,
								hp: n >= 4 && kind < 4 && foe.hp === 20 ? 0 : foe.hp,
							})
					)}
					${this.number(
						'hp',
						t2('HP'),
						HP,
						foe.hp,
						(hp) => this.set({ hp }),
						(n) => (n === 0 ? t('Default') : String(n))
					)}
					${
						kind < 4
							? this.select(
									'weapon',
									t2('Weapon'),
									WEAPON_KEYS.flatMap((_, n) => (n === Weapon.c4 && n !== weapon ? [] : [n])),
									weapon >= 0 ? weapon : 0,
									(n) => t(WEAPONS[n]!.name),
									(n) => this.set({ weapon: WEAPON_KEYS[n], special: undefined })
								)
							: html`<p class="px-4 py-1">${t('Bosses use their built-in attacks.')}</p>`
					}
					${this.number(
						'power',
						t2('Attack power'),
						[-1, ...POWER],
						power,
						(n) => this.set({ power: n === -1 ? undefined : n / 100 }),
						(n) => (n === -1 ? t('Default') : `${Number(n.toFixed(2))}%`),
						t2('A percentage of normal weapon damage. Default uses the enemy type’s damage.')
					)}
					${this.number(
						'delay',
						t2('Appearance delay'),
						[0, 1, 2, 3, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240],
						delay,
						(delaySec) => this.set({ delaySec }),
						(n) => t('{{n}} seconds', { n })
					)}
					${this.number(
						'after',
						t2('Enemies defeated before appearing'),
						Array.from(
							{ length: 1 + level.foes.filter((enemy) => enemy.cell !== cell && !enemy.respawn).length },
							(_, n) => n
						),
						foe.after,
						(after) => this.set({ after }),
						String,
						t2('Both appearance conditions must be met. Only enemies permanently defeated count.')
					)}
					<app-toggle
						name="target"
						?checked=${foe.target}
						@callback=${(event: CustomEvent<boolean>) => this.set({ target: event.detail, respawn: event.detail ? false : foe.respawn })}
					>
						${t('Required for victory')}
					</app-toggle>
					${
						!foe.target
							? html`<app-toggle
									name="respawn"
									?checked=${foe.respawn}
									@callback=${(event: CustomEvent<boolean>) => this.set({ respawn: event.detail })}
									>${t('Respawn after defeat')}</app-toggle
								>`
							: ''
					}
				</app-scroll>
			</div>
			<app-hori stretch class="mt-1 block shrink-0">
				<app-btn name="save" @callback=${this.commit}>${t('Save')}</app-btn>
					<app-btn name="cancel" @callback=${() => void this.close()}>${t('Cancel')}</app-btn>
			</app-hori>
		</div>`;
	}
}
register(EditorEnemyPanel);
