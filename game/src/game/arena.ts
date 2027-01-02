import type { Ev, TanksConst, TanksState } from './types';

// The match loop owns the clock. Both renderers consume confirmed events
// and draw the newest available state without stepping the simulation.
export interface Arena {
	readonly ready: Promise<void>;
	focus: number[];
	centered: boolean;
	zoom: number;
	resize(): void;
	toWorld(clientX: number, clientY: number): [number, number];
	consume(events: readonly Ev[], state: TanksState): void;
	feel(events: readonly Ev[], state: TanksState): void;
	draw(state: TanksState): void;
	destroy(): void;
}

export type ArenaConstructor = new (host: HTMLElement, constants: TanksConst, tags: readonly string[]) => Arena;
