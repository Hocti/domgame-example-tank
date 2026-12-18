// Who is in a versus match, by the order they asked to be: the first controller to press fire is
// P1, the next P2. No controller is a player until it has pressed, and one that has pressed is all
// a match needs: there is nothing per player to choose, so there is no "ready".

export class JoinRoster {
	/** Controller indices, in the order they joined: `joined[0]` is P1. */
	readonly joined: number[] = [];

	constructor(private max: number) {}

	/** The controller's fire button: sit down. False when the match is full or it already sits. */
	press(controllerIndex: number): boolean {
		if (this.joined.includes(controllerIndex) || this.joined.length >= this.max) return false;
		this.joined.push(controllerIndex);
		return true;
	}

	/** Stand up, or unplugged. Whoever joined later moves up. False when it was not sitting. */
	leave(controllerIndex: number): boolean {
		const at = this.joined.indexOf(controllerIndex);
		if (at < 0) return false;
		this.joined.splice(at, 1);
		return true;
	}
}
