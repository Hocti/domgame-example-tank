import type { P2pLobby } from '@domgame-netkit/netlobby';
import type { FrameInputs } from 'roompanel';
import { t } from '../i18n';
import { settings } from '../store/settings';
import { voiceLanguages } from '../store/voiceLanguages';
import { isHostHere, readSetup, roomMatch, roomSeats } from './online';
import { roomNotice } from './roomPanel';

const AFK_MS = 120_000;
let activity = 0;
let nextCheck = 0;
let roomId: string | undefined;
let missingPad = false;
let lastData: Readonly<Record<string, string>> | undefined;
let warnedAt = 0;

export function controllerMissing(missing: boolean): void {
	missingPad = missing;
	nextCheck = 0;
}

export function activeNow(): void {
	activity = performance.now();
}

export function spokenLanguages(raw = ''): string[] {
	return raw
		.slice(0, 80)
		.split(',')
		.slice(0, 5)
		.map((code) => voiceLanguages([code]))
		.filter(Boolean);
}

export function presence(data: Readonly<Record<string, string>>): string | undefined {
	switch (data.presence) {
		case 'away':
			return t('Away');
		case 'settings':
			return t('In settings');
		case 'pad':
			return t('Reconnecting controller');
		case 'result':
			return t('Results');
	}
	return undefined;
}

export function roomUpdates(l: P2pLobby | null, inputs: FrameInputs, now: number): void {
	const room = l?.room;
	if (!l || !room) {
		roomId = undefined;
		lastData = undefined;
		return;
	}
	if (roomId !== room.id) {
		roomId = room.id;
		activity = now;
		nextCheck = 0;
		lastData = undefined;
	}
	if (
		inputs.ui?.ui_pressing.length ||
		inputs.system?.ui_pressing.length ||
		Object.values(inputs.player ?? {}).some((p) => p.ui_pressing.length)
	)
		activity = now;
	if (now < nextCheck) return;
	nextCheck = now + 500;
	const me = room.members.find((m) => m.id === l.self?.id);
	if (!me) return;
	const match = roomMatch(room);
	const status = missingPad
		? 'pad'
		: document.querySelector('app-settings,app-controls,app-match-rules,app-gamepad-config,app-keyboard-config')
			? 'settings'
			: document.querySelector('app-result')
				? 'result'
				: now - activity > AFK_MS && me.data.at !== 'match'
					? 'away'
					: null;
	const languages = settings.get().online.languages.slice(0, 5).join(',') || null;
	if ((me.data.presence ?? null) !== status || (me.data.languages ?? null) !== languages)
		void l.setSelfData({ presence: status, languages }).catch(() => {});
	if (isHostHere()) {
		const players = String(match ? match.seats.length : roomSeats().length);
		if (room.data.players !== players) void l.setRoomData({ players }).catch(() => {});
	}
	if (lastData && lastData !== room.data) {
		const before = readSetup({ data: lastData }),
			after = readSetup(room);
		if (before && after && lastData.setup !== room.data.setup) {
			const changes = Object.keys(after).filter(
				(key) => before[key as keyof typeof before] !== after[key as keyof typeof after]
			);
			const labels: Record<string, string> = {
				mapId: t('Map'),
				levelName: t('Map'),
				mode: t('Mode'),
				timeLimitSec: t('Time limit'),
				scoreTarget: t('Target score'),
				scoreHp: t('HP'),
				lives: t('Lives'),
				cpus: t('CPU players'),
				cpuLevel: t('CPU level'),
				rollback: t('Rollback'),
				udp: t('UDP'),
				delay: t('Input delay'),
				wait: t('Reconnect time'),
				recovery: t('Return to match'),
				departure: t('On disconnect'),
			};
			if (changes.length)
				roomNotice(
					t('Rules changed: {{rules}}', {
						rules: [...new Set(changes.map((k) => labels[k] ?? t('Connection')))].join(' · '),
					})
				);
		}
		if (lastData.noWatch !== room.data.noWatch)
			roomNotice(room.data.noWatch ? t('Spectators disabled') : t('Spectators allowed'));
		if (lastData.accessChange !== room.data.accessChange) roomNotice(t('Room password updated'));
		if (lastData.voice !== room.data.voice)
			roomNotice(room.data.voice === 'off' ? t('Voice chat disabled') : t('Voice chat enabled'));
		if (lastData.closed !== room.data.closed) roomNotice(room.joinable ? t('Room reopened') : t('Room locked'));
		if (lastData.go && !room.data.go && !match) roomNotice(t('Countdown cancelled'));
	}
	if (lastData?.announcement !== room.data.announcement && room.data.announcement)
		roomNotice(t('Announcement: {{text}}', { text: room.data.announcement.slice(0, 120) }));
	lastData = room.data;
}

export function warnUnstable(now: number, unstable: boolean): void {
	if (unstable && now >= warnedAt) {
		warnedAt = now + 30000;
		roomNotice(t('Unstable connection'));
	}
}
