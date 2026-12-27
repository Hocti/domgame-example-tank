import { DguRadioGroup, html, register } from 'domgameui';
import { YES, type Input } from 'controlwrap';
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
		if (l)
			this.offs = [
				l.on('memberDataChanged', () => this.requestUpdate()),
				l.on('memberLeave', () => this.requestUpdate()),
			];
		super.connectedCallback();
	}
	disconnectedCallback(): void {
		for (const off of this.offs.splice(0)) off();
		super.disconnectedCallback();
	}
	private choose(option: string): void {
		if (this.lock || this.unselectable) return;
		this.canCommit = isHostHere();
		this.selectOption(option);
		if (this.canCommit) this.dispatchEvent(new CustomEvent('decide', { detail: option }));
	}
	captureInput(ip: Input): boolean {
		if (YES(ip)) {
			this.choose(this.advisoryValueFor() ?? this.value);
			return true;
		}
		return super.captureInput(ip);
	}
	render() {
		const room = lobby()?.room;
		const id = roomMatch(room)?.id;
		const current = this.advisoryValueFor() ?? (this.canCommit ? this.value : '');
		return html`<div class="space-y-2">
			${this.optionArray.map((option) => {
				const names = room?.members
					.filter((m) => !m.isHost && m.data.suggestion === id + '-' + option)
					.map((m) => m.name);
				return html`<button
					class="w-full rounded-xl border px-3 py-2 font-bold ${option === current && this.activeAny ? 'border-accent bg-accent text-black' : 'border-white/25 bg-white/5'}"
					@click=${() => this.choose(option)}
				>
					${option === 'replay' ? t('Replay') : t('Back to the room')}
					${names?.length ? html`<div class="truncate text-[1rem]">▶ ${names.join(' · ')}</div>` : ''}
				</button>`;
			})}
			<p class="text-[1rem] text-white/70">
				${this.canCommit ? t('Choose with left or right, then confirm.') : t('Suggest with left or right. The host decides.')}
			</p>
		</div>`;
	}
}
register(ReplayChoice);
