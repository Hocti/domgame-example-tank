import { DguRadioGroup, html, register, renderKeyText, hintGlyphCtx, isTouchOnly, onHintsChanged } from 'domgameui';
import { UD, YES, type Input } from 'controlwrap';
import { t } from '../i18n';
import { isHostHere, lobby, roomMatch } from '../net/online';

/** Guests can point at a choice, but only the host can start another session. */
export class ReplayChoice extends DguRadioGroup {
	static readonly tag = 'app-replay';
	private offs: (() => void)[] = [];
	connectedCallback(): void {
		this.mode = 'advisory';
		this.canCommit = isHostHere();
		const l = lobby();
		this.offs.push(onHintsChanged(() => this.requestUpdate()));
		if (l)
			this.offs.push(
				l.on('memberDataChanged', () => this.requestUpdate()),
				l.on('memberLeave', () => this.requestUpdate()),
			);
		super.connectedCallback();
	}
	disconnectedCallback(): void {
		for (const off of this.offs.splice(0)) off();
		super.disconnectedCallback();
	}
	private choose(option: string): void {
		if (this.lock || this.unselectable) return;
		this.canCommit = isHostHere();
		if (option === 'leave' && !this.canCommit) {
			this.dispatchEvent(new Event('leaveresults'));
			return;
		}
		this.selectOption(option);
		if (this.canCommit) this.dispatchEvent(new CustomEvent('decide', { detail: option }));
	}
	captureInput(ip: Input): boolean {
		const step = UD(ip);
		if (step) {
			this.canCommit = isHostHere();
			const options = this.optionArray;
			const from = options.indexOf(this.advisoryValueFor() ?? this.value);
			const next = options[(from + step + options.length) % options.length];
			if (next) this.selectOption(next);
			return true;
		}
		if (YES(ip)) {
			this.choose(this.advisoryValueFor() ?? this.value);
			return true;
		}
		return false;
	}

	getHints() {
		return [];
	}
	render() {
		const room = lobby()?.room;
		const id = roomMatch(room)?.id;
		const current = this.advisoryValueFor() ?? this.value;
		return html`<div class="space-y-2">
			${this.optionArray.map((option) => {
				const names = room?.members
					.filter((m) => !m.isHost && m.data.suggestion === id + '-' + option)
					.map((m) => m.name);
				return html`<button
					class="w-full rounded-xl border px-3 py-2 font-bold ${option === current && this.activeAny ? 'border-accent bg-accent text-black' : 'border-white/25 bg-white/5'}"
					@click=${() => this.choose(option)}
				>
					${option === 'replay' ? t('Replay') : option === 'room' ? t('Back to the room') : t('Leave results')}
					${option === 'leave' ? html` ${renderKeyText('%confirm%', hintGlyphCtx())}` : ''}
					${names?.length ? html`<div class="truncate text-[1rem]">▶ ${names.join(' · ')}</div>` : ''}
				</button>`;
			})}
			${isTouchOnly() ? '' : html`<p class="text-[1rem] text-white/70">
				${renderKeyText(
					this.canCommit ? t('%up% %down% Choose · %confirm% Confirm') : t('%up% %down% Suggest · Host decides'),
					hintGlyphCtx()
				)}
			</p>`}
		</div>`;
	}
}
register(ReplayChoice);
