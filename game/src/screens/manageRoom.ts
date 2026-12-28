import { keepFixedRoomKey } from '../net/playerIdentity';
import { TextPrompt } from '../components/TextPrompt';
import { t } from '../i18n';
import { countdownRunning, isHostHere, lobby, roomMatch } from '../net/online';
import { roomNotice } from '../net/roomPanel';
import { ChoicePanel, type Choice } from './ChoicePanel';
import { MAX_PASSWORD } from './roomLink';

export async function manageRoom(): Promise<void> {
	const l = lobby();
	const room = l?.room;
	if (!room || !l) return;
	const valid = () =>
		lobby() === l && l.room?.id === room.id && isHostHere() && !countdownRunning() && !roomMatch(l.room);
	if (!valid()) return;
	const listed = l.listed !== null;
	const hidden = l.visibility === 'private';
	const choices: Choice[] = [
		{ name: 'lock', label: room.joinable ? t('Lock room') : t('Reopen room') },
		{ name: 'announcement', label: t('Room announcement') },
	];
	if (!roomMatch(room)) {
		choices.push({ name: 'watch', label: room.data.noWatch ? t('Allow spectators') : t('Disable spectators') });
		if (listed) {
			choices.push(
				{ name: 'visibility', label: hidden ? t('Make public') : t('Make private') },
				{ name: 'password', label: room.locked ? t('Change password') : t('Set password') },
				{ name: 'rotate', label: t('Reset invite link') }
			);
		}
	}
	const choice = await ChoicePanel.ask(t('Manage room'), choices);
	if (!choice || !valid()) return;
	try {
		if (choice === 'lock') {
			await l.setJoinable(!room.joinable);
			if (valid()) await l.setRoomData({ closed: room.joinable ? '1' : null });
			return;
		}
		if (choice === 'announcement') {
			const text = await TextPrompt.ask({
				heading: t('Announcement · leave empty to remove'),
				value: room.data.announcement,
				optional: true,
				maxLength: 120,
			});
			if (valid() && text !== null) await l.setRoomData({ announcement: text || null });
			return;
		}
		if (roomMatch(l.room)) return;
		if (choice === 'watch') {
			await l.setRoomData({ noWatch: room.data.noWatch ? null : '1' });
			return;
		}
		if (!listed) return;
		if (choice === 'password') {
			const password = await TextPrompt.ask({
				heading: t('New password · leave empty to remove'),
				optional: true,
				maxLength: MAX_PASSWORD,
			});
			if (password === null || !valid() || roomMatch(l.room)) return;
			await l.changeAccess({ password });
			await l.setRoomData({ accessChange: crypto.randomUUID() });
		} else if (choice === 'visibility' || choice === 'rotate') {
			const ok = await ChoicePanel.ask(t('Replace the current invitation? The old link will stop working.'), [
				{ name: 'replace', label: t('Replace link') },
			]);
			if (ok !== 'replace' || !valid() || roomMatch(l.room)) return;
			const replacementKey = l.ownsFixedId ? crypto.randomUUID() : undefined;
			await l.changeAccess({
				rotate: true,
				replacementKey,
				visibility: choice === 'rotate' ? undefined : hidden ? 'public' : 'private',
			});
			if (replacementKey) keepFixedRoomKey(replacementKey);
			roomNotice(t('Invite replaced. Share the new link.'));
		}
	} catch {
		roomNotice(t('Could not update room access. Try again.'));
	}
}
