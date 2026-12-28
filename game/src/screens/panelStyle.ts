/** The frame every modal panel of this game shares. */
export const PANEL_STYLE =
	'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:2rem;' +
	'background:linear-gradient(135deg,var(--tank-raised),var(--tank-panel) 45%);color:var(--tank-text);' +
	'border:1px solid var(--tank-edge);border-top-color:var(--tank-accent);' +
	'box-shadow:0 24px 80px rgba(0,0,0,.65)';

/** The frame for a short confirmation or text prompt. */
export const PROMPT_STYLE = `${PANEL_STYLE};width:max-content;min-width:min(32rem,94%);max-width:min(44rem,94%)`;

/**
 * A panel whose rows can outgrow a short screen: it stops above the help line at the bottom, and
 * an `app-scroll` inside (in a `min-h-0 flex-1` box under a fixed title) scrolls the rows.
 */
export const SCROLL_PANEL_STYLE = `${PANEL_STYLE};height:clamp(14rem,calc(100% - 12rem),46rem);overflow:hidden`;
