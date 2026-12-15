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
import { ControlWrap, ControllerId, GamepadMaster, type mappingGroup } from 'controlwrap';
import { addLocalOverrides, configureDB, configureLocalOverrides } from 'gamepad_standardizer';
import { notifyHintsChanged } from 'domgameui';
import padOverrides from 'gamepad_standardizer/local_override.txt?raw';
import { GAME_ID } from './identity';
import { MAX_KEYBOARD_PLAYERS, settings } from './store/settings';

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
	// The bundled controller DB and overrides: a shipped game must not need the network to
	// start, and the electron shells load over file://, where the runtime fetch cannot succeed.
	configureDB({ mode: 'bundled' });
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
	GamepadMaster.getInstance().addListener('add', () => {
		applySavedMappings();
		notifyHintsChanged();
	});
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
	// A seat that has just appeared starts on the shipped cluster, not on what it was last left on.
	applySavedMappings();
}

//the mapping a controller is on=================================================
// controlwrap holds the live mapping in memory only, so a rebind is written to the settings and
// put back at boot. Keyed by device — except for keyboards, where controlwrap reports the same
// device string for every seat.

function mappingKey(controllerIndex: number): string {
	const { device } = ControlWrap.getInstance().getDeviceInfo(controllerIndex);
	return ControllerId.isKeyboard(controllerIndex) ? `${device}#${controllerIndex}` : device;
}

/** Write a controller's current mapping down, so the next launch starts on it. */
export function saveMapping(controllerIndex: number): void {
	const mapping = ControlWrap.getInstance().getAllMapping(controllerIndex);
	if (!mapping) return;
	const key = mappingKey(controllerIndex);
	const rest = settings.get().controls.mappings.filter((m) => m.key !== key);
	settings.set({ controls: { mappings: [...rest, { key, mapping }] } });
}

/**
 * Drop a controller's saved mapping — what "Reset" means across launches. Dropped rather than
 * overwritten with the defaults, so a corrected default in a later build still reaches a player
 * who has reset that controller.
 */
export function forgetMapping(controllerIndex: number): void {
	const key = mappingKey(controllerIndex);
	settings.set({ controls: { mappings: settings.get().controls.mappings.filter((m) => m.key !== key) } });
}

/** The shipped mapping of a controller: its keyboard cluster, or the gamepad's. */
function defaultMapping(controllerIndex: number): mappingGroup | undefined {
	if (ControllerId.isGamepad(controllerIndex)) return GAMEPAD_MAPPING;
	return ControllerId.isKeyboard(controllerIndex)
		? KEYBOARD_CLUSTERS[controllerIndex - ControllerId.KEYBOARD_1]
		: undefined;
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

/** Put every saved mapping back on its controller; an action left without a key gets its shipped one. */
function applySavedMappings(): void {
	const cw = ControlWrap.getInstance();
	const saved = settings.get().controls.mappings;
	for (const index of cw.getIndexs()) {
		const entry = saved.find((m) => m.key === mappingKey(index));
		if (!entry) continue;
		try {
			cw.setAllMapping(index, withNewActions(withoutRefused(index, entry.mapping), defaultMapping(index)));
		} catch (e) {
			console.warn(`[${GAME_ID}] a saved mapping no longer fits its controller; keeping the defaults`, e);
		}
	}
}
