import { describe, it, expect } from 'vitest';
import { ControlWrap } from 'controlwrap';
import {
	availableProfiles,
	controlProfile,
	initInput,
	loadProfile,
	saveMapping,
	saveProfile,
	setKeyboardPlayers,
	withNewActions,
} from '../src/input';
import { settings } from '../src/store/settings';

describe('a mapping saved before an action was added', () => {
	const shipped = { fire: ['KeyJ'], swap: ['KeyK'], bomb: ['KeyX'] };

	it('gets the new action on its shipped key', () => {
		expect(withNewActions({ fire: ['KeyF'], swap: ['KeyK'] }, shipped)).toEqual({
			fire: ['KeyF'],
			swap: ['KeyK'],
			bomb: ['KeyX'],
		});
	});

	it('leaves it out when the player put that key to another use, and keeps what was saved', () => {
		expect(withNewActions({ fire: ['KeyX'], swap: ['KeyK'] }, shipped)).toEqual({ fire: ['KeyX'], swap: ['KeyK'] });
		expect(withNewActions({ bomb: ['KeyB'] }, shipped)).toMatchObject({ bomb: ['KeyB'] });
	});
});

describe('Tab, which opens the list of players in an online room', () => {
	it('can be given to no action', () => {
		initInput();
		expect(ControlWrap.getInstance().setMapping(0, 'fire', 'Tab')).toBe(false);
	});

	it('gives way to the shipped key where it was saved before, and leaves the rest alone', () => {
		initInput();
		const cw = ControlWrap.getInstance();
		const { device } = cw.getDeviceInfo(0);
		const mapping = { ...cw.getAllMapping(0)!, fire: 'Tab', dash: 'KeyZ' };
		settings.set({ controls: { profiles: [], assignments: [], mappings: [{ key: `${device}#0`, mapping }] } });
		setKeyboardPlayers(2);
		expect(cw.getAllMapping(0)).toMatchObject({ fire: 'Space', dash: 'KeyZ', nextTab: 'Tab' });
	});
	it('keeps a keyboard profile exclusive and can reload a saved mapping after edits', () => {
		const cw = ControlWrap.getInstance();
		settings.set({ controls: { mappings: [], profiles: [], assignments: [] } });
		setKeyboardPlayers(2);
		expect(controlProfile(0).name).toBe('keyboard-1');
		expect(loadProfile(0, controlProfile(1).id)).toBe(false);
		expect(cw.setMapping(0, 'dash', 'KeyZ')).toBe(true);
		saveMapping(0);
		expect(saveProfile(0, 'John')).toBe(true);
		const { id } = controlProfile(0);
		expect(availableProfiles(1).some((entry) => entry.id === id)).toBe(false);
		expect(cw.setMapping(0, 'dash', 'KeyV')).toBe(true);
		saveMapping(0);
		expect(saveProfile(0, 'Jane', true)).toBe(true);
		expect(controlProfile(0).name).toBe('Jane');
		expect(loadProfile(0, id)).toBe(true);
		expect(cw.getAllMapping(0)).toMatchObject({ dash: 'KeyZ' });
	});
});
