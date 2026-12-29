// Owned component (seeded from domgameui's button).
import { DguButton, register, html } from 'domgameui';
import { t2 } from '../i18n';
import { sfx } from '../audio/sfx';

export class Btn extends DguButton {
	static readonly tag = 'app-btn';
	static observedAttributes = [...DguButton.observedAttributes, 'aria-selected'];

	private _wasActive = false;

	render() {
		const selectedTab = this.getAttribute('aria-selected');
		const disabled = this.lock || this.unselectable;
		if (selectedTab !== null) {
			return html`<button
				type="button"
				role="tab"
				aria-selected=${selectedTab}
				?disabled=${disabled}
				class="tank-tab w-full px-4 py-2 font-semibold"
			>
				${this.content}
			</button>`;
		}
		const size =
			this.getAttribute('variant') === 'hero'
				? 'min-h-36 px-10 py-6 text-[2rem] font-black uppercase tracking-[0.08em]'
				: 'px-7 py-2.5';
		return html`<button
			type="button"
			?disabled=${disabled}
			class="tank-cut tank-action relative flex w-full items-center justify-center gap-2 ${size} font-semibold tracking-wide"
		>
			<span class="tank-marker" aria-hidden="true"></span>
			<span>${this.content}</span>
		</button>`;
	}

	protected updated() {
		if (this.activeAny && !this._wasActive) sfx('select');
		this._wasActive = this.activeAny;
	}

	override getHints() {
		const hints = super.getHints();
		if (this.contextByInfo && this.onContext && !this.lock) hints.push({ action: 'info', label: t2('Options') });
		return hints;
	}

	onPress() {
		sfx('click');
		this.dispatchEvent(new Event('callback'));
		return true;
	}
}
register(Btn);
