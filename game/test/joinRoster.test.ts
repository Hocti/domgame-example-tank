// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { JoinRoster } from '../src/screens/joinRoster';

describe('joining a versus match', () => {
	it('makes whoever presses first P1, whatever controller that is', () => {
		const roster = new JoinRoster(4);
		for (const controller of [100, 0, 1, 103]) roster.press(controller);
		expect(roster.joined).toEqual([100, 0, 1, 103]);
	});

	it('takes a second press as ready, and a third as not ready after all', () => {
		const roster = new JoinRoster(4);
		roster.press(0);
		expect(roster.allReady()).toBe(false);
		roster.press(0);
		expect([roster.isReady(0), roster.allReady()]).toEqual([true, true]);
		roster.press(100);
		expect(roster.allReady()).toBe(false);
		roster.press(0);
		expect(roster.isReady(0)).toBe(false);
	});

	it('steps back one thing at a time on cancel: not ready, out, and then off the screen', () => {
		const roster = new JoinRoster(4);
		roster.press(0);
		roster.press(100);
		roster.press(0);
		expect(roster.cancel(0)).toBe('unready');
		expect(roster.cancel(0)).toBe('left');
		expect(roster.joined).toEqual([100]);
		expect(roster.cancel(0)).toBe('back');
	});

	it('is full at four', () => {
		const roster = new JoinRoster(4);
		for (const controller of [0, 1, 2, 3]) expect(roster.press(controller)).toBe(true);
		expect(roster.press(100)).toBe(false);
		expect(roster.joined).toHaveLength(4);
	});

	it('drops a controller that was unplugged', () => {
		const roster = new JoinRoster(4);
		roster.press(100);
		roster.press(100);
		roster.press(0);
		roster.drop(100);
		expect(roster.joined).toEqual([0]);
		expect(roster.isReady(100)).toBe(false);
	});
});
