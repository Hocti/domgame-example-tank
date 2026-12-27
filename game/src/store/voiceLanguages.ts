export const languages = [
	['zh-TW', '🇹🇼', '臺灣華語'],
	['zh-CN', '🇨🇳', '普通话'],
	['yue-HK', '🇭🇰', '廣東話'],
	['en', '🇬🇧', 'English'],
	['ja', '🇯🇵', '日本語'],
	['ko', '🇰🇷', '한국어'],
	['fr', '🇫🇷', 'Français'],
	['de', '🇩🇪', 'Deutsch'],
	['es', '🇪🇸', 'Español'],
	['it', '🇮🇹', 'Italiano'],
	['pt', '🇵🇹', 'Português'],
	['pt-BR', '🇧🇷', 'Português do Brasil'],
	['ru', '🇷🇺', 'Русский'],
	['pl', '🇵🇱', 'Polski'],
	['tr', '🇹🇷', 'Türkçe'],
	['uk', '🇺🇦', 'Українська'],
	['ar', '🇸🇦', 'العربية'],
	['hi', '🇮🇳', 'हिन्दी'],
	['th', '🇹🇭', 'ไทย'],
	['vi', '🇻🇳', 'Tiếng Việt'],
	['id', '🇮🇩', 'Bahasa Indonesia'],
	['ms', '🇲🇾', 'Bahasa Melayu'],
	['fil', '🇵🇭', 'Filipino'],
	['nl', '🇳🇱', 'Nederlands'],
] as const;

export function voiceLanguageNames(codes: readonly string[]): string {
	return languages.filter(([code]) => codes.includes(code)).map(([, , name]) => name).join(' · ');
}

export function voiceLanguages(codes: readonly string[]): string {
	return [...new Set(codes)]
		.slice(0, 5)
		.map((code) => languages.find((l) => l[0] === code)?.[1] ?? '')
		.join('');
}

export function toggleLanguage(codes: readonly string[], code: string) {
	if (codes.includes(code)) return codes.filter((c) => c !== code);
	return codes.length < 5 && languages.some((l) => l[0] === code) ? [...codes, code] : [...codes];
}
