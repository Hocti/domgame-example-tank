// Owned component. Edit freely.
import { DguListContainer, register, html } from 'domgameui';
import { reactive } from './reactive';
export class List extends DguListContainer {
	static readonly tag = 'app-list';
	declare stretch: boolean;
	static observedAttributes = [...DguListContainer.observedAttributes, 'stretch'];
	static attributeTypes = { ...DguListContainer.attributeTypes, stretch: 'boolean' as const };
	private changes?: MutationObserver;
	private sizes?: ResizeObserver;

	connectedCallback(): void {
		super.connectedCallback();
		if (!this.hasAttribute('arrow')) return;
		this.changes = new MutationObserver(this.moveArrow);
		this.changes.observe(this, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
		this.sizes = new ResizeObserver(this.moveArrow);
		this.sizes.observe(this);
		this.moveArrow();
	}

	disconnectedCallback(): void {
		this.changes?.disconnect();
		this.sizes?.disconnect();
		super.disconnectedCallback();
	}

	private moveArrow = (): void => {
		const arrow = this.querySelector<HTMLElement>(':scope > .tank-list-arrow');
		if (!arrow) return;
		const row = this.querySelector<HTMLElement>(':scope > div > app-btn.active');
		arrow.hidden = !row;
		if (row) arrow.style.top = `${row.offsetTop + row.offsetHeight / 2}px`;
	};

	render() {
		// `w-full`: the host is a flex box, and a column left to its own width sits at the host's left edge.
		return html`<div class="flex w-full flex-col gap-2 ${this.stretch ? 'h-full min-h-0' : ''}">
			${this.content}
		</div>
		${this.hasAttribute('arrow') ? html`<span class="tank-list-arrow" hidden aria-hidden="true"></span>` : ''}`;
	}
}
reactive(List, { stretch: false });
register(List);
