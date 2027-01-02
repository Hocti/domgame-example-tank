import type { TankState, TanksState, TanksConst } from './types';
/** A cell's size on screen at zoom 1, in CSS pixels of the host. **tuning** */
const CELL_PX = 64;
/** Cells kept clear around the tanks the camera follows. **tuning** */
const FOCUS_MARGIN = 3.5;
/** How far the camera moves toward its target each frame. **tuning** */
export const CAMERA_EASE = 0.12;
/** How far above the map the camera may look, in cells: the bars and the tag of a tank in the top row. */
const HEADROOM = 0.75;
/** The living boss nearest tank `t`, other than `t` itself — any living one, with nobody to measure from. */
function nearestBoss(state: TanksState, t: TankState | undefined): TankState | undefined {
	let best: TankState | undefined;
	let near = Infinity;
	for (const b of state.bosses) {
		const o = state.tanks[b.tank]!;
		if (!o.alive || o === t) continue;
		const d = t ? (o.x - t.x) ** 2 + (o.y - t.y) ** 2 : 0;
		if (d < near) {
			near = d;
			best = o;
		}
	}
	return best;
}
/** With the touch controls, the camera keeps the followed tank inside this middle share of the screen. **tuning** */
const CENTRE_BOX = 0.5;

/** Frame in world cells, scale in host pixels per cell. */
export function cameraTarget(
	state: TanksState,
	{ w, h }: TanksConst,
	cw: number,
	ch: number,
	{ zoom, focus, centered }: { zoom: number; focus: number[]; centered: boolean },
	cam: { x: number; y: number; scale: number }
) {
	// A margin round the map: the bars and the tag over a tank in the top row are drawn above it.
	const whole = Math.min(cw / (w + 0.5), ch / (h + 1));
	const wanted = CELL_PX * zoom;
	const alive = state.tanks.filter((t) => t.alive);
	const followed = focus.map((i) => state.tanks[i]!).filter((t) => t.alive);
	const clamp = (mid: number, view: number, size: number, lead = 0): number =>
		view >= size + lead ? (size - lead) / 2 : Math.max(view / 2 - lead, Math.min(size - view / 2, mid));
	// Against a boss the camera holds the player and the nearest one: its attacks are read off the ground round it.
	const boss = nearestBoss(state, followed[0]);
	const fight = boss && followed.length ? [...followed, boss] : undefined;
	if (centered && !fight) {
		const t = followed[0];
		if (!t) return cam.scale ? { ...cam, scale: wanted } : { x: w / 2, y: h / 2, scale: wanted };
		const vw = cw / wanted;
		const vh = ch / wanted;
		const keep = (mid: number, at: number, view: number): number =>
			Math.max(at - (view * CENTRE_BOX) / 2, Math.min(at + (view * CENTRE_BOX) / 2, mid));
		return {
			x: keep(clamp(t.x, vw, w), t.x, vw),
			y: keep(clamp(t.y, vh, h, HEADROOM), t.y, vh),
			scale: wanted,
		};
	}
	if (whole >= wanted) return { x: w / 2, y: h / 2, scale: whole };

	const points = fight ?? (followed.length ? followed : alive);
	let x0 = w / 2;
	let x1 = w / 2;
	let y0 = h / 2;
	let y1 = h / 2;
	if (points.length) {
		x0 = Math.min(...points.map((t) => t.x)) - FOCUS_MARGIN;
		x1 = Math.max(...points.map((t) => t.x)) + FOCUS_MARGIN;
		y0 = Math.min(...points.map((t) => t.y)) - FOCUS_MARGIN;
		y1 = Math.max(...points.map((t) => t.y)) + FOCUS_MARGIN;
	}
	const scale = Math.max(whole, Math.min(wanted, cw / (x1 - x0), ch / (y1 - y0)));
	return {
		x: clamp((x0 + x1) / 2, cw / scale, w),
		y: clamp((y0 + y1) / 2, ch / scale, h, HEADROOM),
		scale,
	};
}
