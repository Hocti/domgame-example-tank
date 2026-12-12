// controlwrap setup: the game's input scheme.
//
// Both ways of aiming are live at once on every device, so there is no mode to choose:
//   - twin-stick — the right stick (or keyboard 1's arrow keys) points the turret and fires;
//   - turret buttons — `turnL` / `turnR` swing the turret and `fire` shoots where it points.
// How the move stick drives depends on the tyre (`game/items.ts`); `dash` is the tyre's own
// move and `gear` changes tyre.
import { ControlWrap, GamepadMaster, type mappingGroup } from 'controlwrap';
import { addLocalOverrides, configureDB, configureLocalOverrides } from 'gamepad_standardizer';
import { notifyHintsChanged } from 'domgameui';
import padOverrides from 'gamepad_standardizer/local_override.txt?raw';

export const PLAY_BUTTONS = ['fire', 'swap', 'turnL', 'turnR', 'dash', 'gear'] as const;
/** Keyboard 1's second direction cluster. A pad aims with its right stick and leaves these unbound. */
export const AIM_BUTTONS = ['aimUp', 'aimDown', 'aimLeft', 'aimRight'] as const;

/**
 * Two players share the keyboard. Seat 2 moves on the arrow keys, which are also seat 1's aim
 * keys — `game/inputAdapter.ts` drops seat 1's arrow aiming for a match seat 2 is playing in.
 */
export const KEYBOARD_CLUSTERS: mappingGroup[] = [
	{
		up: 'KeyW',
		down: 'KeyS',
		left: 'KeyA',
		right: 'KeyD',
		fire: 'Space',
		swap: 'KeyR',
		turnL: 'KeyQ',
		turnR: 'KeyE',
		dash: 'ShiftLeft',
		gear: 'KeyF',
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
		swap: 'ShiftRight',
		turnL: 'Comma',
		turnR: 'Period',
		dash: 'ControlRight',
		gear: 'Quote',
		nextTab: 'Tab',
	},
];

export const GAMEPAD_MAPPING: mappingGroup = {
	fire: 'a',
	swap: 'righttrigger',
	turnL: 'leftshoulder',
	turnR: 'rightshoulder',
	dash: 'lefttrigger',
	gear: 'y',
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
			optional: [...AIM_BUTTONS],
			ui_optional: ['prevTab', 'nextTab'],
			ui_pair: { confirm: 'fire', cancel: 'swap' },
		},
		defaultGamePadmapping: GAMEPAD_MAPPING,
		// The arrow keys belong to the players during a match; menus still get them, because the
		// fixed menu keys are live whenever one person is driving the UI.
		preserveNavKeys: false,
		defaultKeyboardmappings: KEYBOARD_CLUSTERS,
		mouse: false,
		virtual: false,
	});

	GamepadMaster.getInstance().addListener('add', () => notifyHintsChanged());
}
