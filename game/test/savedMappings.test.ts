import { describe, it, expect } from 'vitest';
import { ControlWrap } from 'controlwrap';
import { initInput, setKeyboardPlayers, withNewActions } from '../src/input';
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
		settings.set({ controls: { mappings: [{ key: `${device}#0`, mapping }] } });
		setKeyboardPlayers(2);
		expect(cw.getAllMapping(0)).toMatchObject({ fire: 'Space', dash: 'KeyZ', nextTab: 'Tab' });
	});
});
