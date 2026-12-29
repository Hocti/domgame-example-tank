import { describe, expect, it } from 'vitest';
import type { MatchConfig } from '../src/game/types';
import { initGameI18n, changeLanguage } from '../src/i18n';
import { outcomeOf } from '../src/screens/labels';

initGameI18n();
changeLanguage('en');

const versus: MatchConfig = {
	mapId: 'river',
	timeLimitSec: 0,
	players: [
		{ controllerIndex: 0, cpu: 0, name: 'Alice', team: 0, color: 2 },
		{ controllerIndex: 1, cpu: 0, name: 'Bob', team: 1, color: 3 },
	],
};

describe('match outcome', () => {
	it('announces a campaign victory for the whole squad', () => {
		const campaign = {
			...versus,
			stage: 1,
			solo: true,
			players: [
				...versus.players.map((p) => ({ ...p, team: 0 })),
				{ controllerIndex: -1, cpu: 1, team: 1, color: 1 },
			],
		};
		expect(outcomeOf(campaign, { winner: 0 }).text).toBe('Victory!');
		expect(outcomeOf(campaign, { winner: 1 }).text).toBe('Defeat');
		expect(outcomeOf(campaign, { winner: -1 }).text).toBe('Time up!');
	});

	it('names the team even with only one seat per team, and the player in free-for-all', () => {
		expect(outcomeOf({ ...versus, teamVersus: true }, { winner: 1 }).text).toBe('Team Red wins!');
		expect(outcomeOf(versus, { winner: 1 }).text).toBe('Bob wins!');
		expect(outcomeOf(versus, { winner: -1 }).text).toBe('Draw');
	});
});
