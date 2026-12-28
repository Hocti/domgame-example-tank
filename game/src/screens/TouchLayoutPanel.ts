// Settings › Controls › Touch layout: where each on-screen stick and button sits, and how big it
// is. A finger drags a control; the rows do the same on a pad, a keyboard or a mouse.
import { register, html, UIMaster } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { sfx } from '../audio/sfx';
import { t } from '../i18n';
import { TouchControls } from '../components/TouchControls';
import { DEFAULT_TOUCH_LAYOUT, TOUCH_PARTS, settings, type TouchPart, type TouchSpot } from '../store/settings';
import { AnimPanel } from './transitions';
import '../components';

const SIZES = Array.from({ length: 16 }, (_, k) => 50 + k * 10);
const PLACES = Array.from({ length: 51 }, (_, k) => k * 2);
const pct = (list: number[]) => list.map((n) => `${n}%`).join(',');
const nearest = (list: number[], v: number) =>
	list.reduce((best, n) => (Math.abs(n - v) < Math.abs(best - v) ? n : best), list[0]!);

export class TouchLayoutPanel extends AnimPanel {
	static readonly tag = 'app-touch-layout';
	static suspendOnExit = false;

	static open(): Promise<void> {
		return UIMaster.instance.showPanel(document.createElement(TouchLayoutPanel.tag) as never);
	}

	private selected: TouchPart = 'fire';
	private preview = document.createElement(TouchControls.tag) as TouchControls;

	connectedCallback(): void {
		this.style.cssText =
			'position:absolute;inset:0;color:#fff;background:repeating-conic-gradient(#4e8f4a 0 25%,#58994f 0 50%) 0 0/8rem 8rem';
		this.preview.edit(this.selected, (part, spot) => this.save(part, spot));
		super.connectedCallback();
	}

	protected firstUpdated(): void {
		this.querySelector('.preview-host')!.appendChild(this.preview);
	}

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			this.done();
			return true;
		}
		return super.captureInput(ip);
	}

	private done = () => {
		sfx('back');
		void this.close();
	};

	private label(part: TouchPart): string {
		const labels: Record<TouchPart, string> = {
			move: t('Move stick'),
			aim: t('Aim stick'),
			fire: t('Fire'),
			special: t('Special weapon'),
			bomb: t('Bomb'),
			dash: t('Dash'),
		};
		return labels[part];
	}

	private valueOf(name: string): string {
		return (this.querySelector(`app-select[name=${name}]`) as unknown as { value: string }).value;
	}

	private save(part: TouchPart, spot: TouchSpot): void {
		this.selected = part;
		settings.set({ touch: { layout: { [part]: spot } } });
		this.requestUpdate();
	}

	private onPick = () => {
		this.selected = TOUCH_PARTS.find((p) => this.label(p) === this.valueOf('part')) ?? this.selected;
		this.preview.setLayout(settings.get().touch.layout, this.selected);
		this.requestUpdate();
	};

	private onSpot = () => {
		const num = (name: string) => Number(this.valueOf(name).replace('%', ''));
		this.save(this.selected, { x: num('x'), y: num('y'), size: num('size') });
		this.preview.setLayout(settings.get().touch.layout, this.selected);
	};

	private reset = () => {
		settings.set({ touch: { layout: DEFAULT_TOUCH_LAYOUT } });
		this.preview.setLayout(DEFAULT_TOUCH_LAYOUT, this.selected);
		sfx('select');
		this.requestUpdate();
	};

	render() {
		const spot = settings.get().touch.layout[this.selected];
		return html`<div class="preview-host absolute inset-0"></div>
			<div
				class="absolute left-1/2 top-2 w-[24rem] -translate-x-1/2 rounded-xl bg-[rgb(13,15,24)]/90 p-3 text-[0.95rem] shadow-2xl ring-1 ring-white/15"
			>
				<p class="mb-1 text-center text-[0.8rem] text-white/70">
					${t('Drag a stick or button, or pick it here.')}
				</p>
				<app-list class="block">
					<app-select
						dense
						name="part"
						options=${TOUCH_PARTS.map((p) => this.label(p)).join(',')}
						value=${this.label(this.selected)}
						@callback=${this.onPick}
						>${t('Control')}</app-select
					>
					<app-select
						dense
						adjust
						name="size"
						options=${pct(SIZES)}
						value=${`${nearest(SIZES, spot.size)}%`}
						@callback=${this.onSpot}
						>${t('Size')}</app-select
					>
					<app-select
						dense
						adjust
						name="x"
						options=${pct(PLACES)}
						value=${`${nearest(PLACES, spot.x)}%`}
						@callback=${this.onSpot}
						>${t('Left to right')}</app-select
					>
					<app-select
						dense
						adjust
						name="y"
						options=${pct(PLACES)}
						value=${`${nearest(PLACES, spot.y)}%`}
						@callback=${this.onSpot}
						>${t('Top to bottom')}</app-select
					>
					<app-hori class="block">
						<app-btn name="reset" @callback=${this.reset}>${t('Reset')}</app-btn>
						<app-btn name="done" @callback=${this.done}>${t('Done')}</app-btn>
					</app-hori>
				</app-list>
			</div>`;
	}
}
register(TouchLayoutPanel);
