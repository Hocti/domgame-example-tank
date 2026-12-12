// Who is in a versus match, by the order they asked to be: the first controller to press fire is
// P1, the next P2. No controller is a player until it has pressed.

/** What a cancel press came to. `back` is a controller that was never in, asking to leave the screen. */
export type CancelResult = 'unready' | 'left' | 'back';

export class JoinRoster {
	/** Controller indices, in the order they joined: `joined[0]` is P1. */
	readonly joined: number[] = [];
	private ready = new Set<number>();

	constructor(private max: number) {}

	/** The controller's fire button: join, then say ready, then take that back. False when the match is full. */
	press(controllerIndex: number): boolean {
		if (this.joined.includes(controllerIndex)) {
			if (!this.ready.delete(controllerIndex)) this.ready.add(controllerIndex);
			return true;
		}
		if (this.joined.length >= this.max) return false;
		this.joined.push(controllerIndex);
		return true;
	}

	/** The controller's cancel button: take "ready" back, then leave. Whoever joined later moves up. */
	cancel(controllerIndex: number): CancelResult {
		if (this.ready.delete(controllerIndex)) return 'unready';
		const at = this.joined.indexOf(controllerIndex);
		if (at < 0) return 'back';
		this.joined.splice(at, 1);
		return 'left';
	}

	/** A controller that was unplugged is out. */
	drop(controllerIndex: number): void {
		this.ready.delete(controllerIndex);
		const at = this.joined.indexOf(controllerIndex);
		if (at >= 0) this.joined.splice(at, 1);
	}

	isReady(controllerIndex: number): boolean {
		return this.ready.has(controllerIndex);
	}

	/** Somebody is in, and everybody who is in has said ready. */
	allReady(): boolean {
		return this.joined.length > 0 && this.joined.every((c) => this.ready.has(c));
	}
}
