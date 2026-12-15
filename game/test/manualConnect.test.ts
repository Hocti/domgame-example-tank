// Why two machines found no way to each other, in the words the player can act on.
import { describe, expect, it } from 'vitest';
import type { PathReport } from '@domgame-netkit/netlobby';
import { pathProblem } from '../src/screens/manualConnect';

const path = (local: PathReport['local'], remote: PathReport['remote'], turn = false): PathReport => ({
	turn,
	local,
	remote,
});

describe('a connection that could not be made', () => {
	it('blames the TURN server only when it gave no address', () => {
		expect(pathProblem(path(['host', 'srflx'], ['host'], true), true)).toContain('did not answer');
		expect(pathProblem(path(['host', 'srflx', 'relay'], ['host'], true), true)).toContain('even with your TURN');
	});

	it('says whose network looks blocked, and guesses at neither when both look open', () => {
		expect(pathProblem(path(['host'], ['host', 'srflx']), false)).toContain('Your network');
		expect(pathProblem(path(['host', 'srflx'], ['host']), false)).toContain('The other player');
		expect(pathProblem(path(['host', 'srflx'], ['host', 'srflx']), false)).toContain('A router or firewall');
		expect(pathProblem(path(['host', 'srflx'], []), false)).toContain('A router or firewall');
		expect(pathProblem(undefined, false)).toContain('A router or firewall');
	});
});
