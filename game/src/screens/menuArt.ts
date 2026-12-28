import { html } from 'domgameui';
import { GAME_TITLE } from '../identity';

export function menuLogo() {
	return html`<h1 class="tank-menu-logo" aria-label=${GAME_TITLE}>
		<svg viewBox="0 0 350 111" aria-hidden="true" focusable="false">
			<defs>
				<path id="tank-wordmark" fill-rule="evenodd"
					d="M14 8h66v17H58v59H36V25H14z
						M94 8h28l26 76h-23l-5-16H94l-5 16H66zm5 43h16l-8-27z
						M151 8h22l27 42V8h21v76h-21l-28-42v42h-21z
						M232 8h22v30l24-30h26l-29 34 31 42h-27l-25-34v34h-22z
						M315 8h23l-3 51h-18z M326.5 65a10 10 0 1 1 0 20a10 10 0 0 1 0-20z" />
			</defs>
			<use href="#tank-wordmark" transform="translate(12 5) skewX(-8)" fill="#060f0e" opacity=".85" />
			<use href="#tank-wordmark" transform="translate(11 0) skewX(-8)" fill="#fff0cd" />
			<path d="M14 98h262l13 9H14z" fill="#f0aa58" />
		</svg>
	</h1>`;
}

export function radarBackdrop() {
	return html`<svg class="tank-radar" viewBox="0 0 1328 620" preserveAspectRatio="xMidYMid slice"
		aria-hidden="true" focusable="false">
		<defs>
			<radialGradient id="tank-radar-glow">
				<stop stop-color="#316458" />
				<stop offset="1" stop-color="#0e2422" stop-opacity="0" />
			</radialGradient>
			<pattern id="tank-map-grid" width="38" height="38" patternUnits="userSpaceOnUse">
				<path d="M0 38V0h38" fill="none" stroke="#7bd3b5" opacity=".24" />
			</pattern>
			<pattern id="tank-map-hatch" width="8" height="8" patternUnits="userSpaceOnUse">
				<path d="M-2 2l4-4M0 8l8-8m-2 10 4-4" stroke="#83c7ae" opacity=".42" />
			</pattern>
			<linearGradient id="tank-sweep-fill" x1="0%" y1="100%" x2="86%" y2="5%">
				<stop stop-color="#93ffd1" stop-opacity=".01" />
				<stop offset="1" stop-color="#93ffd1" stop-opacity=".33" />
			</linearGradient>
			<path id="tank-contour-top" d="M-195 43C60-170 112 249 350 89S581 37 723 113 869 48 1017 12" />
			<path id="tank-contour-bottom" d="M-175 652C94 408 168 512 312 556S532 430 648 546 803 717 987 599" />
			<g id="tank-radar-vehicle" stroke="#86d9b9" stroke-width="1.5" stroke-linejoin="round">
				<path d="M-50-66h15q8 0 8 8V58q0 8-8 8h-15q-8 0-8-8V-58q0-8 8-8z
					M35-66h15q8 0 8 8V58q0 8-8 8H35q-8 0-8-8V-58q0-8 8-8z" fill="#163733" />
				<path d="M-54-48h18m-18 14h18m-18 14h18m-18 14h18m-18 14h18m-18 14h18m-18 14h18m-18 14h18
					M36-48h18m-18 14h18m-18 14h18m-18 14h18m-18 14h18m-18 14h18m-18 14h18m-18 14h18" opacity=".42" />
				<path d="M-33-63h66l13 19v91L31 63h-62l-15-16v-91z" fill="#163b34" />
				<path d="M-31-59h62l9 15v84L26 53h-52l-14-13v-84z" fill="#22594b" />
				<path d="M-30-56h60l7 10h-74zm3 86h54l8 9-10 8h-50l-10-8z" fill="#73c5a8" opacity=".62" />
				<path d="M-8-42v-58H8v58l8 30h-32z" fill="#22594b" />
				<path d="M-11-100h22v14h-22z" fill="#478b76" />
				<path d="M-23-17l10-12h26l10 12v30L11 24h-22l-12-11z" fill="#327761" />
				<path d="M-16-15l8-9H8l6 6H-6l-7 8z" fill="#86d9b9" />
				<circle cx="3" cy="5" r="9" fill="#163b34" />
				<circle cx="3" cy="5" r="5" fill="none" />
				<path d="M-22 35h44m-44 6h44" stroke="#163b34" stroke-width="2" />
			</g>
		</defs>

		<rect width="1328" height="620" fill="#0e2422" />
		<ellipse class="tank-radar-glow" cx="435" cy="304" rx="600" ry="405" fill="url(#tank-radar-glow)" />
		<rect class="tank-radar-grid" x="-40" y="-40" width="1410" height="704" fill="url(#tank-map-grid)" />

		<g class="tank-radar-contours" fill="none" stroke="#539884" opacity=".48">
			<use href="#tank-contour-top" y="-48" /><use href="#tank-contour-top" y="-36" />
			<use href="#tank-contour-top" y="-24" /><use href="#tank-contour-top" y="-12" />
			<use href="#tank-contour-top" /><use href="#tank-contour-top" y="12" />
			<use href="#tank-contour-top" y="24" /><use href="#tank-contour-top" y="36" />
		</g>
		<g class="tank-radar-contours-low" fill="none" stroke="#539884" opacity=".39">
			<use href="#tank-contour-bottom" y="-45" /><use href="#tank-contour-bottom" y="-30" />
			<use href="#tank-contour-bottom" y="-15" /><use href="#tank-contour-bottom" />
			<use href="#tank-contour-bottom" y="15" /><use href="#tank-contour-bottom" y="30" />
			<use href="#tank-contour-bottom" y="45" />
		</g>

		<g class="tank-radar-rings" fill="none" stroke="#70bca6" opacity=".52">
			<path d="M94 304h676M432-24v656" opacity=".65" />
			<circle cx="432" cy="304" r="63" /><circle cx="432" cy="304" r="124" />
			<circle cx="432" cy="304" r="185" /><circle cx="432" cy="304" r="246" />
			<circle cx="432" cy="304" r="300" />
		</g>
		<path class="tank-radar-sweep" d="M432 304 351 15a300 300 0 0 1 369 198z" fill="url(#tank-sweep-fill)" />

		<g class="tank-radar-terrain" fill="url(#tank-map-hatch)" stroke="#64a691" opacity=".69">
			<rect x="165" y="382" width="50" height="32" /><rect x="268" y="101" width="50" height="32" />
			<rect x="541" y="152" width="50" height="32" /><rect x="611" y="431" width="50" height="32" />
			<rect x="724" y="351" width="50" height="32" /><rect x="118" y="527" width="50" height="32" />
		</g>
		<g class="tank-radar-route" stroke="#85dfbe">
			<path d="M210 478 360 359 488 380 616 281 715 303" fill="none" stroke-width="2" stroke-dasharray="5 8" opacity=".7" />
			<g fill="#c4ffdf" stroke="#215347" stroke-width="3">
				<circle cx="210" cy="478" r="4.5" /><circle cx="360" cy="359" r="4.5" />
				<circle cx="488" cy="380" r="4.5" /><circle cx="616" cy="281" r="4.5" />
				<circle cx="715" cy="303" r="4.5" /><circle cx="667" cy="116" r="4.5" />
				<circle cx="224" cy="194" r="4.5" />
			</g>
		</g>
		<g class="tank-radar-unit">
			<use href="#tank-radar-vehicle" transform="translate(445 282) rotate(34) scale(1.65)" />
		</g>
		<g class="tank-radar-unit-secondary">
			<use href="#tank-radar-vehicle" transform="translate(251 416) rotate(63) scale(.68)" opacity=".77" />
		</g>
		<path class="tank-radar-corners" d="M73 112V49h64m531 0h65v63M73 504v63h64m531 0h65v-63"
			fill="none" stroke="#7bd3b5" stroke-width="2" opacity=".72" />
	</svg>`;
}
