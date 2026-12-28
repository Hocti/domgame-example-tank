// Owned component — the app's alert/confirm skin. Registered via AlertPanel.use() in app.ts.
import { DguAlertPanel, AlertPanel, register, html } from 'domgameui';
import { t } from '../i18n';
import { PROMPT_STYLE } from '../screens/panelStyle';

export class AppAlert extends DguAlertPanel {
	static readonly tag = 'app-alert';
	connectedCallback() {
		this.style.cssText = PROMPT_STYLE;
		super.connectedCallback();
	}
	// Yes/No/Cancel are real app-btn cursor children, so they are keyboard/gamepad-navigable
	// (left/right) and confirm activates whichever is selected. The base captureInput still
	// bubbles a raw cancel press to "No"/"Cancel", and the default-selection logic in UIMaster
	// highlights the first button (Yes / OK) the moment the panel appears.
	render() {
		return html`<div class="flex flex-col gap-7 text-[1.4rem]">
			<div class="break-words leading-relaxed">${this.content}</div>
			<div class="flex justify-center gap-3">
				${
					this.alertType === 'alert'
						? html`<app-btn class="min-w-[8rem]" @callback=${this._onYes}>${t('OK')}</app-btn>`
						: html`<app-btn class="min-w-[8rem]" @callback=${this._onYes}>${t('Yes')}</app-btn>
								<app-btn class="min-w-[8rem]" @callback=${this._onNo}>${t('No')}</app-btn>
								${
									this.withCancel
										? html`<app-btn class="min-w-[8rem]" @callback=${this._cancel}
												>${t('Cancel')}</app-btn
											>`
										: ''
								}`
				}
			</div>
		</div>`;
	}
}
register(AppAlert);
AlertPanel.use(AppAlert);
