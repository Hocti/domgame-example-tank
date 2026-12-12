/** The frame every modal panel of this game shares. */
export const PANEL_STYLE =
	'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:2rem;' +
	'border-radius:1rem;background:rgb(13,15,24);color:#fff;border:1px solid rgba(255,255,255,.12);' +
	'box-shadow:0 24px 80px rgba(0,0,0,.7)';

/**
 * A panel whose rows can outgrow a short screen: it stops above the help line at the bottom, and
 * an `app-scroll` inside (in a `min-h-0 flex-1` box under a fixed title) scrolls the rows.
 */
export const SCROLL_PANEL_STYLE = `${PANEL_STYLE};height:clamp(14rem,calc(100% - 12rem),46rem);overflow:hidden`;
