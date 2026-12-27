import { describe, it, expect, afterEach } from 'vitest';
import { settings } from '../src/store/settings';
import { canEnter, filterRooms, playerCount, savedRooms, updateSavedRoom } from '../src/store/roomHistory';
import { voiceLanguages, toggleLanguage } from '../src/store/voiceLanguages';

const room = {
	id: 'abc',
	name: 'Peter',
	memberCount: 2,
	maxMembers: 8,
	locked: false,
	joinable: true,
	data: { players: '4' },
};
afterEach(() => {
	settings.set({ online: { savedRooms: [] } });
});
describe('room browser', () => {
	it('retains favorites and watches, deduplicates visits and isolates directories', () => {
		updateSavedRoom('A', room, { favorite: true, joined: 1 });
		updateSavedRoom('B', room, { watch: true });
		for (let i = 2; i <= 30; i++) updateSavedRoom('A', { ...room, id: String(i) }, { joined: i });
		expect(savedRooms('A')).toHaveLength(21);
		updateSavedRoom('A', { ...room, name: 'new' }, { joined: 31 });
		expect(savedRooms('A')).toHaveLength(21);
		expect(savedRooms('A')[0]).toMatchObject({ id: 'abc', name: 'new', favorite: true, watch: false });
		updateSavedRoom('A', room, null);
		expect(savedRooms('A')).toHaveLength(20);
		expect(savedRooms('B')[0]).toMatchObject({ watch: true, favorite: false });
	});
	it('distinguishes devices and players, filters closed rooms and orders by seats', () => {
		const small = { ...room, id: '123', name: 'ABC house', data: { players: '1' } };
		const closed = { ...room, data: { players: '8', closed: '1' } };
		expect(canEnter(room)).toBe(true);
		expect(canEnter(closed)).toBe(false);
		expect(playerCount(room)).toBe(4);
		expect(
			filterRooms([small, closed, room], { text: 'ABC', filter: 'open', sort: 'players' }, () => false)
		).toEqual([room, small]);
		expect(filterRooms([small, room], { text: '', filter: 'waiting', sort: 'default' }, (r) => r === room)).toEqual(
			[small]
		);
	});
	it('keeps five independent spoken languages and never echoes unknown codes', () => {
		const all = ['zh-TW', 'zh-CN', 'yue-HK', 'ja', 'ko'];
		expect(voiceLanguages(all)).toBe('🇹🇼🇨🇳🇭🇰🇯🇵🇰🇷');
		expect(voiceLanguages(['fake'])).toBe('');
		expect(toggleLanguage(all, 'en')).toEqual(all);
		expect(toggleLanguage(toggleLanguage(all, 'ko'), 'en')).toEqual([...all.slice(0, 4), 'en']);
	});
});
