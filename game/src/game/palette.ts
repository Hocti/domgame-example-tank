/** Seat colours, shared by the canvas and the DOM HUD. */
export const SEAT_COLORS = [0x4f9dff, 0xff5a5a, 0x5fd66b, 0xffc94a] as const;

export function seatCss(color: number): string {
	return `#${SEAT_COLORS[color % SEAT_COLORS.length]!.toString(16).padStart(6, '0')}`;
}
