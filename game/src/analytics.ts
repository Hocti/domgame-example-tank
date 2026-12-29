const SITE_ORIGIN = 'https://tank.domgamenetkit.pages.dev';
const GOOGLE_TAG_ID = 'G-5YHGE3BFV4';
const SCRIPT_ID = 'tank-google-tag';

export function startAnalytics(): void {
	if (location.origin !== SITE_ORIGIN || document.getElementById(SCRIPT_ID)) return;

	const analyticsWindow = window as Window & { dataLayer?: unknown[] };
	const dataLayer = (analyticsWindow.dataLayer ??= []);
	function gtag(..._command: unknown[]): void {
		dataLayer.push(arguments);
	}

	// Room addresses use the fragment. Report only the site's own path and the referring origin.
	gtag('set', {
		page_location: location.origin + location.pathname,
		page_referrer: document.referrer ? new URL(document.referrer).origin + '/' : '',
		allow_google_signals: false,
		allow_ad_personalization_signals: false,
	});
	gtag('js', new Date());

	const script = document.createElement('script');
	script.id = SCRIPT_ID;
	script.async = true;
	script.referrerPolicy = 'no-referrer';
	script.src = `https://www.googletagmanager.com/gtm.js?id=${GOOGLE_TAG_ID}`;
	document.head.append(script);
}
