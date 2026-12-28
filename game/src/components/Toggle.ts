import { DguButton, register, html } from 'domgameui';
import { sfx } from '../audio/sfx';
import { t } from '../i18n';

export class Toggle extends DguButton {
	static readonly tag = 'app-toggle';
	static observedAttributes = [...DguButton.observedAttributes, 'checked'];
	static attributeTypes = { ...DguButton.attributeTypes, checked: 'boolean' as const };
	declare checked: boolean;
	private wasActive = false;

	protected updated(): void {
		if (this.activeAny && !this.wasActive) sfx('select');
		this.wasActive = this.activeAny;
	}

	onPress(): boolean {
		sfx('click');
		this.dispatchEvent(new CustomEvent<boolean>('callback', { detail: !this.checked }));
		return true;
	}

	render() {
		const checked = Boolean(this.checked);
		return html`<button
			type="button"
			role="switch"
			aria-checked=${String(checked)}
			?disabled=${this.lock || this.unselectable}
			class="dgu-hit tank-cut tank-choice tank-toggle flex w-full items-center justify-between gap-3 px-4 ${this.hasAttribute('dense') ? 'py-1' : 'py-2'}"
		>
			<span class="flex items-center gap-2">
				<span class="tank-marker" aria-hidden="true"></span>
				<span>${this.label ?? ''}${this.content}</span>
			</span>
			<span class="tank-switch-state flex items-center gap-2" aria-hidden="true">
				${checked ? t('On') : t('Off')}
				<span class="tank-switch-track"></span>
			</span>
		</button>`;
	}
}
register(Toggle);
