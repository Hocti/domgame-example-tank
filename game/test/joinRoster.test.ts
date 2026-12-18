// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { JoinRoster } from '../src/screens/joinRoster';

describe('joining a versus match', () => {
	it('makes whoever presses first P1, whatever controller that is', () => {
		const roster = new JoinRoster(4);
		for (const controller of [100, 0, 1, 103]) roster.press(controller);
		expect(roster.joined).toEqual([100, 0, 1, 103]);
	});

	it('takes a second press as nothing: sitting down is all there is, no "ready"', () => {
		const roster = new JoinRoster(4);
		expect(roster.press(0)).toBe(true);
		expect(roster.press(0)).toBe(false);
		expect(roster.joined).toEqual([0]);
	});

	it('lets a player stand up, and whoever joined later moves up', () => {
		const roster = new JoinRoster(4);
		roster.press(0);
		roster.press(100);
		expect(roster.leave(0)).toBe(true);
		expect(roster.joined).toEqual([100]);
		expect(roster.leave(0)).toBe(false);
	});

	it('is full at four', () => {
		const roster = new JoinRoster(4);
		for (const controller of [0, 1, 2, 3]) expect(roster.press(controller)).toBe(true);
		expect(roster.press(100)).toBe(false);
		expect(roster.joined).toHaveLength(4);
	});
});
