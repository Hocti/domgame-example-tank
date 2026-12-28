import { AlertPanel, html } from 'domgameui';
import { ControlWrap, ControllerId } from 'controlwrap';
import { SOLO_CONTROLLER } from '../game/types';
import { TextPrompt } from '../components/TextPrompt';
import { t } from '../i18n';
import { availableProfiles, controlProfile, loadProfile, saveProfile } from '../input';
import { ChoicePanel } from './ChoicePanel';

export function profileButton(index: number, update: () => void) {
	return html`<app-btn name=${`profile-${index}`} @callback=${() => void editProfile(index, update)}
		>${controlProfile(index).name}</app-btn
	>`;
}

async function editProfile(index: number, update: () => void) {
	const profile = controlProfile(index);
	const action = await ChoicePanel.ask(t('Control profile · {{name}}', { name: profile.name }), [
		{ name: 'load', label: t('Load profile') },
		{ name: 'save', label: t('Save profile') },
		{ name: 'copy', label: t('Save as new profile') },
		{ name: 'rename', label: t('Rename profile') },
	]);
	if (action === 'load') {
		const id = await ChoicePanel.ask(
			t('Load profile'),
			availableProfiles(index).map(({ id, name }) => ({ name: id, label: name }))
		);
		if (id) loadProfile(index, id);
	} else if (action === 'save') {
		saveProfile(index);
	} else if (action === 'rename' || action === 'copy') {
		const heading = action === 'rename' ? t('Rename profile') : t('Save as new profile');
		const name = await TextPrompt.ask({ heading, value: profile.name, maxLength: 16 });
		if (name && !saveProfile(index, name, action === 'rename'))
			await AlertPanel.alert(html`${t('That profile name is already in use.')}`);
	}
	update();
}

/** The profile names the player. A physical pad also identifies the hardware in local UI. */
export function profileName(controllerIndex: number): string {
	if (controllerIndex === SOLO_CONTROLLER) return controlProfile(ControllerId.KEYBOARD_1).name;
	if (ControllerId.isVirtual(controllerIndex)) return t('Touch');
	return controlProfile(controllerIndex).name;
}

export function localName(controllerIndex: number): string {
	const name = profileName(controllerIndex);
	if (!ControllerId.isGamepad(controllerIndex)) return name;
	const pad = ControlWrap.getInstance().getGamepadExtra(controllerIndex);
	const hardware = pad?.getName() || pad?.lastGamepad.id;
	return hardware ? `${name}-${hardware}` : name;
}
