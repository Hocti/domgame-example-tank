import { describe, it, expect } from 'vitest';
import { withNewActions } from '../src/input';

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
