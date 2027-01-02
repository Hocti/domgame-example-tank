// A short menu over whatever is on screen: a heading, a few choices, and cancel. A pad's Start
// opens one on the screens that hold no cursor of their own (the join screen) and on the rules
// panel, so every action there has a control a pad can reach.
import { UIMaster, register, html } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { sfx } from '../audio/sfx';
import { t } from '../i18n';
import { PANEL_STYLE, SCROLL_PANEL_STYLE } from './panelStyle';
import { AnimPanel } from './transitions';
import '../components';

export type Choice = { name: string; label: unknown; help?: string };

export class ChoicePanel extends AnimPanel {
	static readonly tag = 'app-choice';
	static suspendOnExit = false;
	/** The join screen under it keeps counting down. */
	static readonly overGame = true;

	required = false;
	heading = '';
	choices: Choice[] = [];
	private answered = false;
	answer: (name: string | null) => void = () => {};

	/** The chosen choice's `name`, or null for cancel. Required choices cannot be cancelled. */
	static ask(heading: string, choices: Choice[], required = false): Promise<string | null> {
		const panel = document.createElement(ChoicePanel.tag) as ChoicePanel;
		panel.heading = heading;
		panel.required = required;
		panel.allowUserClose = !required;
		panel.choices = choices;
		return new Promise((resolve) => {
			panel.answer = resolve;
			void UIMaster.instance.showPanel(panel as never);
		});
	}

	connectedCallback(): void {
		this.style.cssText = this.required || this.choices.length > 7 ? SCROLL_PANEL_STYLE : PANEL_STYLE;
		super.connectedCallback();
	}

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			if (this.required) return true;
			sfx('back');
			void this.pick(null);
			return true;
		}
		return super.captureInput(ip);
	}

	private async pick(name: string | null): Promise<void> {
		if (this.answered) return;
		this.answered = true;
		await this.close();
		this.answer(name);
	}

	override async close(): Promise<void> {
		await super.close();
		if (!this.answered) {
			this.answered = true;
			this.answer(null);
		}
	}

	render() {
		const list = html`<app-list class="block text-[1.3rem]">
			${this.choices.map(
				(c) =>
					html`<app-btn name=${c.name} help=${c.help ?? ''} @callback=${() => void this.pick(c.name)}
						>${c.label}</app-btn
					>`
			)}
		</app-list>`;
		return html`<div class="flex h-full w-[24rem] max-w-full flex-col">
			${this.heading ? html`<h2 class="mb-4 text-center text-[1.8rem] font-black">${this.heading}</h2>` : ''}
			${this.required || this.choices.length > 7 ? html`<div class="min-h-0 flex-1"><app-scroll>${list}</app-scroll></div>` : list}
			${this.required ? '' : html`<app-btn name="cancel" @callback=${() => void this.pick(null)}>${t('Cancel')}</app-btn>`}
		</div>`;
	}
}
register(ChoicePanel);
