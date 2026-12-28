// controlwrap setup: the game's input scheme.
//
// The move stick (or keys) says which way to drive, whatever the tyre. Aiming is separate and
// never fires: a pad's right stick, keyboard 1's arrow keys, or — keyboard 1 only — the mouse
// (`mouseAim.ts`), whose left button is `fire`, right button `special` and middle button `bomb`.
// A seat with nothing to aim with shoots the way its hull faces. `dash` is the tyre's own move.
//
// Controllers are K1–K4 (people sharing the keyboard, two unless the Controls panel says
// otherwise) and G1–G4 (gamepads). Each has its own mapping, changed in the Controls panel and
// kept in the settings. None of them is a player number: a versus match seats whoever presses
// `fire` first as P1 (`screens/JoinScreen.ts`).
import { ControlWrap, ControllerId, GamepadMaster, localSeatOf, type mappingGroup } from 'controlwrap';
import { addLocalOverrides, configureLocalOverrides } from 'gamepad_standardizer';
import { notifyHintsChanged } from 'domgameui';
import padOverrides from 'gamepad_standardizer/local_override.txt?raw';
import { GAME_ID } from './identity';
import { MAX_KEYBOARD_PLAYERS, settings, type ControlProfile, type ProfileAssignment } from './store/settings';

export const PLAY_BUTTONS = ['fire', 'special', 'bomb', 'dash', 'swap', 'gear'] as const;
/** Keyboard 1's second direction cluster. A pad aims with its right stick and leaves these unbound. */
export const AIM_BUTTONS = ['aimUp', 'aimDown', 'aimLeft', 'aimRight'] as const;
/** The step back through weapons and tyres. A pad has them on its d-pad (`inputAdapter.ts`), so it leaves these unbound. */
export const BACK_BUTTONS = ['swapBack', 'gearBack'] as const;

/**
 * Up to four players share the keyboard, each on a cluster of their own: K1 WASD, K2 the arrow
 * keys, K3 IJKL, K4 the numeric keypad. The arrow keys are also K1's aim keys —
 * `game/inputAdapter.ts` drops K1's arrow aiming for a match another keyboard seat is playing in.
 * Tab is in every cluster on purpose: it is `nextTab`, the one key they share.
 */
export const KEYBOARD_CLUSTERS: mappingGroup[] = [
	{
		up: 'KeyW',
		down: 'KeyS',
		left: 'KeyA',
		right: 'KeyD',
		fire: 'Space',
		special: 'KeyE',
		bomb: 'KeyX',
		dash: 'ShiftLeft',
		swap: 'KeyR',
		swapBack: 'KeyQ',
		gear: 'KeyF',
		gearBack: 'KeyC',
		aimUp: 'ArrowUp',
		aimDown: 'ArrowDown',
		aimLeft: 'ArrowLeft',
		aimRight: 'ArrowRight',
		nextTab: 'Tab',
	},
	{
		up: 'ArrowUp',
		down: 'ArrowDown',
		left: 'ArrowLeft',
		right: 'ArrowRight',
		fire: 'Slash',
		special: 'Period',
		bomb: 'Backslash',
		dash: 'ControlRight',
		swap: 'ShiftRight',
		swapBack: 'Comma',
		gear: 'Quote',
		gearBack: 'Semicolon',
		nextTab: 'Tab',
	},
	{
		up: 'KeyI',
		down: 'KeyK',
		left: 'KeyJ',
		right: 'KeyL',
		fire: 'KeyH',
		special: 'KeyO',
		bomb: 'KeyM',
		dash: 'KeyN',
		swap: 'KeyU',
		swapBack: 'KeyY',
		gear: 'KeyP',
		gearBack: 'BracketLeft',
		nextTab: 'Tab',
	},
	{
		up: 'Numpad8',
		down: 'Numpad5',
		left: 'Numpad4',
		right: 'Numpad6',
		fire: 'Numpad0',
		special: 'NumpadDecimal',
		bomb: 'Numpad9',
		dash: 'NumpadEnter',
		swap: 'NumpadAdd',
		swapBack: 'NumpadMultiply',
		gear: 'NumpadSubtract',
		gearBack: 'NumpadDivide',
		nextTab: 'Tab',
	},
];

/**
 * RT fires, RB the special weapon, LT dashes, LB the bomb slot (owner, 2026-12-14). The d-pad steps through tyres
 * (up, down back) and weapons (right, left back) — read in `inputAdapter.ts`, as controlwrap does
 * not bind the d-pad; Y and X do the forward steps too, for a player who rebinds them.
 */
export const GAMEPAD_MAPPING: mappingGroup = {
	fire: 'righttrigger',
	special: 'rightshoulder',
	bomb: 'leftshoulder',
	dash: 'lefttrigger',
	gear: 'y',
	swap: 'x',
};

export function initInput(): void {
	// Inlined: the library would fetch this file beside its own module, which file:// blocks.
	configureLocalOverrides({ includeDefault: false });
	addLocalOverrides(padOverrides);

	ControlWrap.getInstance().wrappedInit({
		requirement: {
			direction: { dpad: true, analog: 2 },
			button: [...PLAY_BUTTONS],
			optional: [...AIM_BUTTONS, ...BACK_BUTTONS],
			ui_optional: ['prevTab', 'nextTab'],
			ui_pair: { confirm: 'fire', cancel: 'swap' },
		},
		defaultGamePadmapping: GAMEPAD_MAPPING,
		// The arrow keys belong to the players during a match; menus still get them, because the
		// fixed menu keys are live whenever one person is driving the UI.
		preserveNavKeys: false,
		// It opens the list of players in an online room, at any moment of a match.
		reservedKeys: ['Tab'],
		defaultKeyboardmappings: KEYBOARD_CLUSTERS,
		mouse: false,
		virtual: false,
	});

	ControlWrap.getInstance().setPlayerCountFromKeyboard(clampKeyboardPlayers(settings.get().controls.keyboardPlayers));
	applySavedMappings();
	GamepadMaster.getInstance().addListener('add', applySavedMappings);
}

//keyboard seats=================================================================

function clampKeyboardPlayers(n: number): number {
	return Math.min(MAX_KEYBOARD_PLAYERS, Math.max(1, Math.round(n) || 1));
}

/** Change how many players share the keyboard, live. K1 always exists. */
export function setKeyboardPlayers(n: number): void {
	const count = clampKeyboardPlayers(n);
	settings.set({ controls: { keyboardPlayers: count } });
	ControlWrap.getInstance().setPlayerCountFromKeyboard(count);
	// Restore the profiles of the keyboard seats now available.
	applySavedMappings();
}

// Profile defaults are virtual until edited. Assignments store the live draft separately
// so loading the saved profile can undo edits, including after a restart.

function kindOf(index: number): ControlProfile['kind'] {
	return ControllerId.isGamepad(index) ? 'gamepad' : 'keyboard';
}

function assignmentKey(index: number): string {
	const kind = kindOf(index);
	if (kind === 'keyboard') return `keyboard:${index}`;
	const device = ControlWrap.getInstance().getGamepadExtra(index)?.lastGamepad.id;
	return `gamepad:${device ?? 'unknown'}:${index}`;
}

function factoryProfiles(kind: ControlProfile['kind']): ControlProfile[] {
	return KEYBOARD_CLUSTERS.map((mapping, i) => {
		const name = `${kind}-${i + 1}`;
		return { id: name, name, kind, mapping: kind === 'keyboard' ? mapping : GAMEPAD_MAPPING };
	});
}

function factoryProfile(index: number): ControlProfile {
	const slot = localSeatOf(index)?.slot ?? 0;
	return factoryProfiles(kindOf(index))[slot % MAX_KEYBOARD_PLAYERS]!;
}

function assignment(index: number): ProfileAssignment | undefined {
	return settings.get().controls.assignments.find((entry) => entry.key === assignmentKey(index));
}

function profiles(kind: ControlProfile['kind']): ControlProfile[] {
	const byId = new Map(factoryProfiles(kind).map((profile) => [profile.id, profile]));
	for (const profile of settings.get().controls.profiles) {
		if (profile.kind === kind) byId.set(profile.id, profile);
	}
	return [...byId.values()];
}

export function controlProfile(index: number): ControlProfile {
	const current = assignment(index);
	return (
		profiles(kindOf(index)).find((profile) => profile.id === (current?.id ?? factoryProfile(index).id)) ??
		factoryProfile(index)
	);
}

export function availableProfiles(index: number): ControlProfile[] {
	const kind = kindOf(index);
	const taken = new Set<string>();
	if (kind === 'keyboard') {
		for (let i = ControllerId.KEYBOARD_1; i < ControllerId.KEYBOARD_1 + MAX_KEYBOARD_PLAYERS; i++) {
			if (i === index) continue;
			const entry = assignment(i);
			if (entry) taken.add(entry.id);
			else if (i - ControllerId.KEYBOARD_1 < settings.get().controls.keyboardPlayers)
				taken.add(factoryProfiles(kind)[i - ControllerId.KEYBOARD_1]!.id);
		}
	}
	return profiles(kind).filter((profile) => !taken.has(profile.id));
}

function assign(index: number, id: string, draft?: mappingGroup, profile?: ControlProfile): void {
	const controls = settings.get().controls;
	const key = assignmentKey(index);
	settings.set({
		controls: {
			assignments: [...controls.assignments.filter((entry) => entry.key !== key), { key, id, draft }],
			profiles: profile ? [...controls.profiles.filter((entry) => entry.id !== id), profile] : controls.profiles,
		},
	});
}

export function loadProfile(index: number, id: string): boolean {
	const profile = availableProfiles(index).find((entry) => entry.id === id);
	if (!profile || !ControlWrap.getInstance().getIndexs().includes(index)) return false;
	if (!applyMapping(index, profile.mapping ?? defaultMapping(index) ?? {})) return false;
	assign(index, id);
	return true;
}

export function saveProfile(index: number, name?: string, rename = false): boolean {
	const cw = ControlWrap.getInstance();
	if (!cw.getIndexs().includes(index)) return false;
	const current = controlProfile(index);
	const mapping = cw.getAllMapping(index);
	if (!mapping) return false;
	const next = name === undefined ? current : { ...current, name, id: rename ? current.id : crypto.randomUUID() };
	if (
		name !== undefined &&
		profiles(current.kind).some(
			(entry) => entry.id !== next.id && entry.name.toLowerCase() === next.name.toLowerCase()
		)
	)
		return false;
	assign(index, next.id, rename ? assignment(index)?.draft : undefined, {
		...next,
		mapping: rename ? current.mapping : mapping,
	});
	// Pads sharing the saved profile pick up its new mapping unless they have a draft of their own.
	if (!rename && ControllerId.isGamepad(index)) {
		for (const other of cw.getIndexs()) {
			if (
				other !== index &&
				ControllerId.isGamepad(other) &&
				controlProfile(other).id === next.id &&
				!assignment(other)?.draft
			)
				applyMapping(other, mapping);
		}
	}
	return true;
}

export function saveMapping(index: number): void {
	const mapping = ControlWrap.getInstance().getAllMapping(index);
	if (mapping) assign(index, controlProfile(index).id, mapping);
}

export function resetMapping(index: number): void {
	const cw = ControlWrap.getInstance();
	cw.resetDefault(index);
	saveMapping(index);
}

function defaultMapping(index: number): mappingGroup | undefined {
	return factoryProfile(index).mapping;
}

/**
 * A saved mapping with every action added since it was saved (the bomb button, owner 2026-12-14)
 * on its shipped key — unless the player has put that key to another use.
 */
export function withNewActions(saved: mappingGroup, shipped: mappingGroup | undefined): mappingGroup {
	if (!shipped) return saved;
	const used = new Set(Object.values(saved).flat());
	const added = Object.entries(shipped).filter(
		([action, keys]) => !(action in saved) && [keys].flat().every((key) => !used.has(key))
	);
	return { ...saved, ...Object.fromEntries(added) };
}

/** A saved mapping without the keys controlwrap refuses: one that was free when saved may be reserved now. */
function withoutRefused(controllerIndex: number, saved: mappingGroup): mappingGroup {
	const cw = ControlWrap.getInstance();
	const fits = ([action, keys]: [string, string | string[]]): boolean =>
		[keys].flat().every((key) => cw.checkMapping(controllerIndex, action, key));
	return Object.fromEntries(Object.entries(saved).filter(fits));
}

function applyMapping(index: number, mapping: mappingGroup): boolean {
	try {
		ControlWrap.getInstance().setAllMapping(
			index,
			withNewActions(withoutRefused(index, mapping), defaultMapping(index))
		);
		return true;
	} catch (e) {
		console.warn(`[${GAME_ID}] a saved mapping no longer fits its controller`, e);
		return false;
	}
}

/** Restore the assigned profile and migrate the previous per-seat name and mapping on first use. */
function restoreProfile(index: number): void {
	const cw = ControlWrap.getInstance();
	const current = assignment(index);
	if (current) {
		const mapping = current.draft ?? controlProfile(index).mapping;
		if (mapping) applyMapping(index, mapping);
		return;
	}
	const factory = factoryProfile(index);
	const { device } = cw.getDeviceInfo(index);
	const legacy = kindOf(index) === 'keyboard' ? `${device}#${index}` : device;
	const mapping = settings.get().controls.mappings.find((entry) => entry.key === legacy)?.mapping;
	const slot = localSeatOf(index)?.slot;
	const name = slot === undefined ? '' : settings.get().seatNames[slot]?.trim();
	const base =
		availableProfiles(index).find((profile) => profile.id === factory.id) ?? availableProfiles(index)[0] ?? factory;
	const imported =
		name || mapping
			? { ...base, id: crypto.randomUUID(), name: name || factory.name, mapping: mapping ?? base.mapping }
			: undefined;
	const profile = imported ?? base;
	assign(index, profile.id, undefined, imported);
	if (profile.mapping) applyMapping(index, profile.mapping);
}

function applySavedMappings(): void {
	const cw = ControlWrap.getInstance();
	for (const index of cw.getIndexs()) {
		if (ControllerId.isKeyboard(index)) {
			restoreProfile(index);
			continue;
		}
		const pad = cw.getGamepadExtra(index);
		// Legacy pad mappings used the standardizer's device name or VID/PID.
		// Wait for that information, and check that the slot still holds this pad.
		void pad?.ready
			.then(() => {
				if (cw.getGamepadExtra(index) !== pad) return;
				restoreProfile(index);
				notifyHintsChanged();
			})
			.catch((err) => console.warn(`[${GAME_ID}] could not restore the gamepad profile`, err));
	}
}
