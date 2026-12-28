// The room panel (`roompanel`) over this game's room: who is here and how far away, the host's
// controls, voice, leaving. Everything is read from the lobby at call time, because a player
// disconnects and connects again several times a session and the lobby is a new one each time.
import { AlertPanel, html } from 'domgameui';
import { INPUT_DELAY, UI_MAX_TUNING_FRAMES } from '@domgame-netkit/netplay';
import { Ch, PingMeter, type P2pLobby } from '@domgame-netkit/netlobby';
import {
	initRoomPanel,
	type Departure,
	type FrameInputs,
	type RoomMember,
	type RoomPanelController,
	type RoomPort,
	type TuningPatch,
	type VoiceTransport,
} from 'roompanel';
import { manageRoom } from '../screens/manageRoom';
import { activeNow, presence, roomUpdates, spokenLanguages, warnUnstable } from './roomStatus';
import { t } from '../i18n';
import { settings } from '../store/settings';
import { savedHosts, setSavedHost } from '../store/roomHistory';
import { validPlayerId } from './playerIdentity';
import { nav } from '../app';
import { seatCss } from '../game/palette';
import { sfx } from '../audio/sfx';
import {
	countdownRunning,
	AUTO_ROLLBACK,
	ROLLBACK_START,
	activeSession,
	encodeSetup,
	isAway,
	isHostHere,
	lobby,
	readSetup,
	roomMatch,
	roomSeats,
	signalServer,
	whereabouts,
	type RoomSetup,
} from './online';

/** Room data: 'off' while the host keeps the room silent. */
const VOICE = 'voice';
/** Room data: a JSON list of the members the host has muted for everyone. */
const MUTED = 'muted';
/** How often an open panel asks which connections go through a TURN server. */
const PATHS_MS = 2000;

let controller: RoomPanelController | undefined;
let bound: P2pLobby | null = null;
let pings: PingMeter | null = null;
let offs: (() => void)[] = [];
/** The members reached through a TURN server, as of the last look. */
let viaTurn = new Set<string>();
let pathsAt = 0;
const departures = new Map<string, Departure>();
let onVoice: ((from: string, data: Uint8Array) => void) | undefined;
const listeners = new Set<() => void>();

function changed(): void {
	for (const cb of listeners) cb();
}

function failed(err: unknown): void {
	void AlertPanel.alert(
		html`${t('That did not work: {{why}}', { why: err instanceof Error ? err.message : String(err) })}`
	);
}

function muted(): string[] {
	try {
		const v = JSON.parse(lobby()?.room?.data[MUTED] ?? '[]') as unknown;
		return Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string') : [];
	} catch {
		return [];
	}
}

async function readPaths(l: P2pLobby): Promise<void> {
	const others = (l.room?.members ?? []).filter((m) => m.id !== l.self?.id);
	const paths = await Promise.all(others.map((m) => l.pathTo(m.id).catch(() => null)));
	if (bound === l) viaTurn = new Set(others.filter((_, i) => paths[i]?.relayed).map((m) => m.id));
}

function members(): RoomMember[] {
	const l = lobby();
	const room = l?.room;
	if (!l || !room) return [];
	const match = roomMatch(room);
	const seats = match ? [] : roomSeats();
	const measured = activeSession()?.pings() ?? {};
	return room.members.map((m) => {
		const isSelf = m.id === l.self?.id;
		const at = whereabouts(m);
		const ping = measured[m.id] ?? pings?.of(m.id);
		const row: RoomMember = {
			id: m.id,
			name: m.name,
			isSelf,
			isHost: m.isHost,
			pingMs: isSelf || ping === undefined ? undefined : Math.round(ping),
			...pings?.quality(m.id),
			languages: spokenLanguages(m.data.languages),
			progress:
				m.data.load !== undefined && Number.isFinite(Number(m.data.load))
					? Math.min(100, Math.max(0, Number(m.data.load)))
					: undefined,
			turn: viaTurn.has(m.id),
			reconnecting: isAway(m.id),
		};
		if (match && match.machines.includes(m.id) && at === 'match')
			row.players = match.seats.flatMap((s, k) => (s.m === m.id ? [{ name: s.name, color: seatCss(s.color ?? k), team: s.team ?? k }] : []));
		else if (match) row.status = t('Waiting for the next match');
		else if (at === 'join')
			row.players = seats.flatMap((s, k) => (s.memberId === m.id ? [{ name: s.name, color: seatCss(s.color ?? k) }] : []));
		else row.status = t('On the way');
		row.status = presence(m.data) ?? (row.progress !== undefined ? t('Loading…') : row.status);
		return row;
	});
}

/** The host's choice for the room, kept for the next match too. */
function writeTuning(patch: TuningPatch): void {
	const l = lobby();
	const setup = l?.room && readSetup(l.room);
	if (!l || !setup || !isHostHere()) return;
	const next: RoomSetup = { ...setup };
	if (patch.inputDelay !== undefined) next.delay = Math.max(1, patch.inputDelay);
	if (patch.autoDelay !== undefined) next.delay = patch.autoDelay ? 0 : (activeSession()?.inputDelay ?? INPUT_DELAY);
	if (patch.rollbackFrames !== undefined) next.rollback = patch.rollbackFrames;
	if (patch.autoRollback !== undefined)
		next.rollback = patch.autoRollback ? AUTO_ROLLBACK : (activeSession()?.rollbackFrames ?? ROLLBACK_START);
	void l.setRoomData(encodeSetup(next)).catch(failed);
}

function currentHost(id: string) {
	const l = lobby();
	const room = l?.room;
	if (!room || !l.caps.listRooms || isHostHere() || room.hostId !== id) return;
	const host = room.members.find((member) => member.id === id);
	if (host && validPlayerId(host.data.playerId))
		return { id: host.data.playerId, name: host.name, server: signalServer(), lastRoom: room.id };
}

const port: RoomPort = {
	inRoom: () => !!lobby()?.room,
	selfId: () => (lobby()?.room ? (lobby()?.self?.id ?? null) : null),
	isHost: isHostHere,
	members,
	hostSaved(id) {
		const host = currentHost(id);
		if (host) return savedHosts(host.server).some((saved) => saved.id === host.id);
	},
	toggleSavedHost(id) {
		const host = currentHost(id);
		if (host) setSavedHost(host, !savedHosts(host.server).some((saved) => saved.id === host.id));
	},
	departure: (id) => departures.get(id),

	powers() {
		const l = lobby();
		const playing = !!roomMatch(l?.room);
		const counting = countdownRunning();
		return {
			kick: !counting && !!l?.caps.kick,
			transferHost: !!l?.caps.transferHost && !playing && !counting,
			transferHostNote: playing ? t('To hand the room to somebody, end the match first.') : undefined,
			// The room screen has the invite, with its link and QR code.
			invite: false,
			tuning: !counting,
			manage: !counting && !playing,
			voice: true,
		};
	},

	kick(id) {
		void lobby()?.kick(id, undefined, { ban: true }).catch(failed);
	},

	async transferHost(id) {
		await lobby()?.transferHost(id);
	},

	leave() {
		sfx('back');
		void lobby()
			?.leaveRoom()
			.catch(() => {})
			.then(() => nav.toOnline());
	},

	invite() {},
	manage() {
		void manageRoom();
	},

	tuning() {
		const room = lobby()?.room;
		const setup = room && readSetup(room);
		if (!setup) return null;
		// A guest's session knows the numbers but not who sets them; the room's settings say that.
		const session = activeSession();
		const auto = setup.rollback === AUTO_ROLLBACK;
		return {
			inputDelay: session?.inputDelay ?? (setup.delay || INPUT_DELAY),
			rollbackFrames: session?.rollbackFrames ?? (auto ? ROLLBACK_START : setup.rollback),
			autoDelay: setup.delay === 0,
			autoRollback: auto,
			max: UI_MAX_TUNING_FRAMES,
		};
	},

	setTuning(patch) {
		if (!isHostHere() || countdownRunning()) return;
		const session = activeSession();
		if (session) {
			const { inputDelay, rollbackFrames, autoDelay: delay, autoRollback: rollback } = patch;
			if (inputDelay !== undefined || rollbackFrames !== undefined)
				session.setTuning({ inputDelay, rollbackFrames });
			if (delay !== undefined || rollback !== undefined) session.setAutoTuning({ delay, rollback });
		}
		writeTuning(patch);
	},

	voiceAllowed: () => lobby()?.room?.data[VOICE] !== 'off',

	setVoiceAllowed(on) {
		void lobby()
			?.setRoomData({ [VOICE]: on ? null : 'off' })
			.catch(failed);
	},

	hostMuted: (id) => muted().includes(id),

	setHostMuted(id, on) {
		const here = new Set(lobby()?.room?.members.map((m) => m.id));
		const next = muted().filter((other) => other !== id && here.has(other));
		if (on) next.push(id);
		void lobby()
			?.setRoomData({ [MUTED]: next.length ? JSON.stringify(next) : null })
			.catch(failed);
	},

	onChange(cb) {
		listeners.add(cb);
		return () => listeners.delete(cb);
	},
};

const voice: VoiceTransport = {
	get selfId() {
		return lobby()?.self?.id ?? '';
	},
	get maxBytes() {
		return lobby()?.caps.maxUnreliableBytes || 1200;
	},
	send(to, data) {
		if (lobby()?.room) lobby()!.send(to, Ch.voice, data, 'unreliable');
	},
	sendSignal(to, data) {
		if (lobby()?.room) lobby()!.send(to, Ch.voice, data, 'reliable');
	},
	sendAttention(to) {
		if (lobby()?.room) lobby()!.send(to, Ch.voice, Uint8Array.of(0), 'reliable');
	},
	onPacket(cb) {
		onVoice = cb;
		return () => (onVoice = undefined);
	},
};

function bind(next: P2pLobby | null): void {
	for (const off of offs.splice(0)) off();
	pings?.dispose();
	pings = next && new PingMeter(next);
	bound = next;
	viaTurn = new Set();
	departures.clear();
	if (next)
		offs = [
			next.on('memberJoin', changed),
			next.on('memberLeave', ({ id, reason }) => {
				departures.set(id, reason === 'timeout' || reason === 'kicked' ? reason : 'left');
				changed();
			}),
			next.on('peerState', changed),
			next.on('memberDataChanged', changed),
			next.on('roomDataChanged', changed),
			next.on('hostChanged', changed),
			next.on('roomClosed', changed),
			next.on('message', (m) => {
				if (m.ch === Ch.voice) onVoice?.(m.from, m.data);
			}),
		];
	changed();
}

export function initGameRoomPanel(): void {
	if (controller) return;
	window.addEventListener('pointerdown', activeNow);
	window.addEventListener('keydown', activeNow);
	controller = initRoomPanel({
		voicePreferencesKey: 'tanks:room-audio:v1',
		defaultMic: () => settings.get().online.mic,
		room: port,
		voice,
		t,
		noticeVolume: () => settings.get().audio.se / 100,
		tabKey: () => true,
		infoShowsPanel: true,
	});
}

/** Once per rendered frame, with what controlwrap read. */
export function roomPanelFrame(inputs: FrameInputs): void {
	if (!controller) return;
	if (lobby() !== bound) bind(lobby());
	const now = performance.now();
	roomUpdates(bound, inputs, now);
	if (bound?.room && now - pathsAt > PATHS_MS) {
		if (roomMatch(bound.room))
			warnUnstable(
				now,
				members().some(
					(m) => !m.isSelf && ((m.jitterMs ?? 0) > 65 || (m.lossPercent ?? 0) >= 15 || (m.pingMs ?? 0) > 300)
				)
			);
		pathsAt = now;
		if (controller.isOpen) void readPaths(bound);
	}
	controller.frame(inputs);
}

export function roomOpenNotice(text: string): void {
	controller?.notify(text);
}

export function openRoomPanel(): void {
	controller?.open();
}

/** Ask the player whether to leave the room, and take them out of it if they say so. */
export function askToLeaveRoom(): void {
	controller?.leave();
}

/** Tell this player something about the room, in passing. Translated. */
export function roomNotice(text: string): void {
	controller?.say(text);
}
