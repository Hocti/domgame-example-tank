// Questions about the grid that both the simulation and the CPU brain ask.
import { TANK_HALF } from './constants';
import { Wheel } from './items';
import { Tile, type TankState, type TanksConst, type TanksState } from './types';

export function cellAt(c: TanksConst, x: number, y: number): number {
	const cx = Math.floor(x);
	const cy = Math.floor(y);
	if (cx < 0 || cy < 0 || cx >= c.w || cy >= c.h) return -1;
	return cy * c.w + cx;
}

export function isBlock(tile: number): boolean {
	return tile === Tile.tree || tile === Tile.brick || tile === Tile.rock;
}

/** Shells, beams and thrown rocks stop here; water and stalls let them through. */
export function stopsShots(tile: number): boolean {
	return isBlock(tile) || tile === Tile.steel || tile === Tile.shop;
}

export function hasFloat(t: TankState): boolean {
	return (t.wheels & (1 << Wheel.float)) !== 0;
}

/** Open ground: a tank can stand on it and an item can lie on it. Water counts — floats reach it. */
export function isGround(tile: number): boolean {
	return tile === Tile.floor || tile === Tile.water || tile === Tile.ice || tile === Tile.lava || isBelt(tile);
}

export function isBelt(tile: number): boolean {
	return tile >= Tile.beltUp && tile <= Tile.beltLeft;
}

export function isTrack(tile: number): boolean {
	return tile === Tile.rail || tile === Tile.station;
}

export function solidForTank(tile: number, t: TankState): boolean {
	if (tile === Tile.water) return !hasFloat(t);
	return isBlock(tile) || tile === Tile.steel || tile === Tile.shop;
}

export function tankOverlapsCell(t: TankState, c: TanksConst, cell: number): boolean {
	const cx = (cell % c.w) + 0.5;
	const cy = Math.floor(cell / c.w) + 0.5;
	return Math.abs(t.x - cx) < 0.5 + TANK_HALF && Math.abs(t.y - cy) < 0.5 + TANK_HALF;
}

/** True when nothing that stops a shot lies on the straight line between two points. */
export function clearShot(s: TanksState, c: TanksConst, x0: number, y0: number, x1: number, y1: number): boolean {
	const dx = x1 - x0;
	const dy = y1 - y0;
	const steps = Math.ceil(Math.sqrt(dx * dx + dy * dy) / 0.2);
	for (let i = 1; i < steps; i++) {
		const cell = cellAt(c, x0 + (dx * i) / steps, y0 + (dy * i) / steps);
		if (cell < 0 || stopsShots(s.tile[cell]!)) return false;
	}
	return true;
}
