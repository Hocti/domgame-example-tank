import { YES, type Input } from 'controlwrap';
import { DguSelector, register, html } from 'domgameui';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';

export class Select extends DguSelector {
	static readonly tag = 'app-select';
	private _wasActive = false;

	/** An adjustment row only changes through its arrows. */
	private get adjustment(): boolean {
		return this.hasAttribute('adjust');
	}

	private get canChange(): boolean {
		return !this.lock && !this.unselectable && this.optionArray.length > 1;
	}

	override add(delta: -1 | 1): void {
		if (this.canChange) super.add(delta);
	}

	private step(delta: -1 | 1, event: Event): void {
		event.stopPropagation();
		this.add(delta);
	}

	render() {
		const bordered = this.canChange && !this.adjustment;
		const label = html`${this.label ?? ''}${this.content}`;
		return html`<div
			class="tank-select ${bordered ? 'tank-cut tank-choice' : 'tank-adjust'} flex w-full items-center justify-between gap-2 px-4 ${this.hasAttribute('dense') ? 'py-1' : 'py-1.5'}"
			@click=${bordered ? () => this.add(1) : undefined}
		>
			<span class="flex min-w-0 items-center gap-2">
				<span class="tank-marker" aria-hidden="true"></span>
				<span class="min-w-0 break-words">${label}</span>
			</span>
			<span class="flex shrink-0 items-center">
				<button type="button" class="tank-arrow" ?disabled=${!this.canChange}
					aria-label=${t('Left')} @click=${(event: Event) => this.step(-1, event)}>‹</button>
				${bordered
					? html`<button type="button" class="tank-value" @click=${(event: Event) => this.step(1, event)}>${this.value}</button>`
					: html`<span class="tank-value">${this.value}</span>`}
				<button type="button" class="tank-arrow" ?disabled=${!this.canChange}
					aria-label=${t('Right')} @click=${(event: Event) => this.step(1, event)}>›</button>
			</span>
		</div>`;
	}

	getHints() {
		return super.getHints().map((hint) => ({
			...hint,
			label: t2('Change'),
			show: this.canChange && (!this.adjustment || hint.action !== 'confirm'),
		}));
	}

	captureInput(ip: Input): boolean {
		if (this.adjustment && YES(ip)) return true;
		return super.captureInput(ip);
	}

	protected updated() {
		if (this.activeAny && !this._wasActive) sfx('select');
		this._wasActive = this.activeAny;
	}
}
register(Select);
