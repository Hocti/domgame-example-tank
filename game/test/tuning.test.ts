// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it, expect } from 'vitest';
import { TUNE } from '../src/game/constants';
import { CHARGED_SHOTS, ITEMS, Item, TIRES, Tire, WEAPONS, Weapon, weaponItem } from '../src/game/items';
import { applyTuning, parseCsv, tuningFingerprint, TUNING_FILES, type TuningText } from '../src/game/tuning';

const shipped = Object.fromEntries(
	TUNING_FILES.map((f) => [f, readFileSync(join(process.cwd(), 'assets', 'tuning', `${f}.csv`), 'utf8')])
) as TuningText;

/** The shipped files with one cell of one row changed. */
function withCell(file: keyof TuningText, id: string, column: string, value: string): TuningText {
	const lines = shipped[file].split('\n');
	const head = lines.find((l) => l.startsWith('id,') || l.startsWith('key,'))!.split(',');
	const col = head.indexOf(column);
	const at = lines.findIndex((l) => l.split(',')[0] === id);
	const cells = lines[at]!.split(',');
	cells[col] = value;
	lines[at] = cells.join(',');
	return { ...shipped, [file]: lines.join('\n') };
}

afterEach(() => applyTuning(shipped));

describe('the balance files', () => {
	it('read as a spreadsheet saves them: a BOM, CRLF, quotes, notes and blank lines', () => {
		const rows = parseCsv('﻿# a note\r\nid,name\r\n\r\na,"b, ""c"""\r\n');
		expect(rows.map((r) => r.cells)).toEqual([
			['id', 'name'],
			['a', 'b, "c"'],
		]);
		expect(rows.map((r) => r.line)).toEqual([2, 4]);
	});

	it('put every weapon, tyre, item and object number in play', () => {
		expect(WEAPONS[Weapon.cannon]!.damage).toBe(8);
		expect(WEAPONS[Weapon.nuke]!.slot).toBe('special');
		expect(WEAPONS[Weapon.mortar]!.slot).toBe('bomb');
		expect(WEAPONS[Weapon.axe]!.slot).toBe('melee');
		expect(WEAPONS[Weapon.nuke]!.ammo).toBe(1);
		expect(CHARGED_SHOTS.map((c) => c.frames)).toEqual([28, 76]);
		expect(TIRES[Tire.hover]!.water).toBe(true);
		expect(ITEMS[Item.gem]!.money).toBe(40);
		expect(ITEMS[Item.cannonUp]!.max).toBe(1);
		expect(TUNE.TREE_HP).toBe(4);
	});

	it('price a weapon’s item from the weapon’s own row', () => {
		applyTuning(withCell('weapons', 'ricochet', 'price', '77'));
		expect(ITEMS[weaponItem(Weapon.ricochet)]!.price).toBe(77);
	});

	it('change what a weapon does the moment they are applied', () => {
		applyTuning(withCell('weapons', 'cannon', 'damage', '12.5'));
		expect(WEAPONS[Weapon.cannon]!.damage).toBe(12.5);
	});

	it('change nothing, and say where, when a cell is not a number', () => {
		expect(() =>
			applyTuning({ ...withCell('weapons', 'cannon', 'damage', '12x'), objects: shipped.objects })
		).toThrow(/weapons\.csv line \d+: damage "12x" is not a number/);
		expect(WEAPONS[Weapon.cannon]!.damage).toBe(8);
	});

	it('change nothing when a later file is wrong, even if the earlier ones are fine', () => {
		const text = {
			...withCell('weapons', 'cannon', 'damage', '50'),
			objects: shipped.objects.replace('TREE_HP,4', 'TREE_HP,x'),
		};
		expect(() => applyTuning(text)).toThrow(/objects\.csv line \d+: value "x"/);
		expect(WEAPONS[Weapon.cannon]!.damage).toBe(8);
	});

	it('refuse a missing row, an unknown one and a doubled one', () => {
		const lines = shipped.tires.split('\n');
		expect(() =>
			applyTuning({ ...shipped, tires: lines.filter((l) => !l.startsWith('legs,')).join('\n') })
		).toThrow(/tires\.csv line 1: missing legs/);
		expect(() => applyTuning({ ...shipped, tires: `${shipped.tires}skates,1,0,0,0,1,1,0,10,5\n` })).toThrow(
			/no id "skates"/
		);
		expect(() => applyTuning({ ...shipped, tires: `${shipped.tires}legs,1,0,0,0,1,1,0,10,5\n` })).toThrow(
			/"legs" is listed twice/
		);
	});

	it('refuse a special weapon of a kind the special trigger cannot fire', () => {
		expect(() => applyTuning(withCell('weapons', 'beam', 'slot', 'special'))).toThrow(
			/a beam cannot go in the special slot/
		);
		expect(() => applyTuning(withCell('weapons', 'ricochet', 'slot', 'special'))).toThrow(/needs ammo/);
	});

	it('refuse a second cannon upgrade: one gives every charged shot', () => {
		expect(() => applyTuning(withCell('items', 'cannonUp', 'max', '2'))).toThrow(/cannonUp max must be 1/);
	});

	it('give a different fingerprint for different numbers, and the same for the same', () => {
		const before = tuningFingerprint();
		applyTuning(withCell('tires', 'wheels', 'speed', '0.06'));
		expect(tuningFingerprint()).not.toBe(before);
		applyTuning({ ...shipped, weapons: shipped.weapons.replace(/\n/g, '\r\n') });
		expect(tuningFingerprint()).toBe(before);
	});
});
