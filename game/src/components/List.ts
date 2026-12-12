// Owned component. Edit freely.
import { DguListContainer, register, html } from 'domgameui';
export class List extends DguListContainer {
	static readonly tag = 'app-list';
	render() {
		// `w-full`: the host is a flex box, and a column left to its own width sits at the host's left edge.
		return html`<div class="flex w-full flex-col gap-2">${this.content}</div>`;
	}
}
register(List);
