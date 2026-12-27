import { t2 } from '../i18n';

export const languages = [
	['zh-TW', '🇹🇼', t2('Taiwan · Mandarin')],
	['zh-CN', '🇨🇳', t2('China · Putonghua')],
	['yue-HK', '🇭🇰', t2('Hong Kong · Cantonese')],
	['en', '🇬🇧', t2('English')],
	['ja', '🇯🇵', t2('Japanese')],
	['ko', '🇰🇷', t2('Korean')],
	['fr', '🇫🇷', t2('French')],
	['de', '🇩🇪', t2('German')],
	['es', '🇪🇸', t2('Spanish')],
	['it', '🇮🇹', t2('Italian')],
	['pt', '🇵🇹', t2('Portuguese')],
	['pt-BR', '🇧🇷', t2('Brazilian Portuguese')],
	['ru', '🇷🇺', t2('Russian')],
	['pl', '🇵🇱', t2('Polish')],
	['tr', '🇹🇷', t2('Turkish')],
	['uk', '🇺🇦', t2('Ukrainian')],
	['ar', '🇸🇦', t2('Arabic')],
	['hi', '🇮🇳', t2('Hindi')],
	['th', '🇹🇭', t2('Thai')],
	['vi', '🇻🇳', t2('Vietnamese')],
	['id', '🇮🇩', t2('Indonesian')],
	['ms', '🇲🇾', t2('Malay')],
	['fil', '🇵🇭', t2('Filipino')],
	['nl', '🇳🇱', t2('Dutch')],
] as const;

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
