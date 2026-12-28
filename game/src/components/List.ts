// Owned component. Edit freely.
import { DguListContainer, register, html } from 'domgameui';
import { reactive } from './reactive';
export class List extends DguListContainer {
	static readonly tag = 'app-list';
	declare stretch: boolean;
	static observedAttributes = [...DguListContainer.observedAttributes, 'stretch'];
	static attributeTypes = { ...DguListContainer.attributeTypes, stretch: 'boolean' as const };
	render() {
		// `w-full`: the host is a flex box, and a column left to its own width sits at the host's left edge.
		return html`<div class="flex w-full flex-col gap-2 ${this.stretch ? 'h-full min-h-0' : ''}">
			${this.content}
		</div>`;
	}
}
reactive(List, { stretch: false });
register(List);
