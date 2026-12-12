// Owned component (seeded from `domgameui add button`). Edit freely.
import { DguButton, register, html } from 'domgameui';
import { sfx } from '../audio/sfx';

export class Btn extends DguButton {
	static readonly tag = 'app-btn';
	private _wasActive = false;

	render() {
		const dim = this.lock ? 'opacity-40 grayscale' : this.unselectable ? 'opacity-25' : '';
		const size =
			this.getAttribute('variant') === 'hero'
				? 'min-h-36 px-10 py-6 text-[2rem] font-black uppercase tracking-[0.08em]'
				: 'px-7 py-2.5';
		return html`<button
			type="button"
			class="group relative w-full flex items-center justify-center gap-2 rounded-xl border ${size}
				font-semibold tracking-wide transition-all duration-150 outline-none cursor-pointer
				${
					this.activeAny
						? 'dgu-selected bg-accent text-black border-accent scale-[1.03]'
						: 'bg-white/5 text-white/85 border-white/15 hover:bg-white/10 hover:border-white/30'
				}
				${dim}"
		>
			<span
				class="dgu-caret text-black text-[0.8em] ${this.activeAny ? 'inline-block' : 'hidden'}"
				aria-hidden="true"
				>▶</span
			>
			<span>${this.content}</span>
		</button>`;
	}

	protected updated() {
		if (this.activeAny && !this._wasActive) sfx('select');
		this._wasActive = this.activeAny;
	}

	onPress() {
		sfx('click');
		this.dispatchEvent(new Event('callback'));
		return true;
	}
}
register(Btn);
