// Playing with people on other machines: one lobby at a time, the room's settings as room data,
// and the moment a room becomes a match.
//
// There is no game server. The host's page is the room (`netlobby`'s `P2pLobby`), players reach
// it over WebRTC, and `SIGNAL_SERVER` only lists rooms and passes the two descriptions a WebRTC
// connection needs. Each machine brings one tank, driven by every controller it has.
import { MatchSession, seatOwners, type MatchLink } from '@hocti/netplay';
import { P2pLobby, type RoomBrief, type RoomDetail } from 'netlobby';
import { SignalClient, signalBaseUrl } from 'netsignal';
import { randomSeed } from 'utils/rng';
import { t2 } from '../i18n';
import { ONLINE_GAME_ID, SIGNAL_SERVER } from '../identity';
import type { LevelDef } from '../game/levels';
import { tanksMatchGame, type TanksMatchSession } from '../game/matchGame';
import { tuningFingerprint } from '../game/tuning';
import { MAX_TANKS, scoreRules, type VersusRules } from '../game/matchSetup';
import { SOLO_CONTROLLER, type MatchConfig, type PlayerSetup } from '../game/types';
import { settings } from '../store/settings';

/** Public STUN: it tells two players behind home routers their own outside address. */
const ICE_SERVERS: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];

/** What the host decides for the room. Kept short: it is listed with the room. */
export type RoomSetup = VersusRules & {
	mapId: string;
	/** The name of the host's drawn level, when one is chosen instead of a generated arena. */
	levelName: string;
	timeLimitSec: number;
	lives: number;
	cpus: number;
	cpuLevel: number;
};

/** The host's word that a match begins: which machine has which corner. `n` tells one start from the next. */
type Start = { n: number; seats: string[] };

let live: P2pLobby | null = null;
/** The newest start this machine has acted on, and in which room, so returning to the room does not start it again. */
let acted = { room: '', n: 0 };
/** The drawn level the host chose for its room. It reaches the others inside the match config. */
let level: LevelDef | undefined;
const SESSION_NAME = `Tank-${Math.floor(1000 + Math.random() * 9000)}`;

export function lobby(): P2pLobby | null {
	return live;
}

/** The name other players see: the one chosen, or one made up for this session. */
export function playerName(): string {
	return settings.get().online.name || SESSION_NAME;
}

/** Where rooms are listed: the player's own choice of server, or the game's. */
export function signalServer(): string {
	return signalBaseUrl(settings.get().online.server) ?? SIGNAL_SERVER;
}

function identityToken(): string {
	let key = settings.get().online.clientKey;
	if (!key) {
		key = crypto.randomUUID();
		settings.set({ online: { clientKey: key } });
	}
	return key;
}

/** Reach the signalling server and stand ready to list, open or join a room. */
export async function connect(): Promise<P2pLobby> {
	disconnect();
	// Rooms are listed per set of balance numbers: machines that would play different ones never meet.
	const rendezvous = new SignalClient(signalServer(), `${ONLINE_GAME_ID}.${tuningFingerprint()}`);
	const health = await rendezvous.health();
	if (!health.ok) throw new Error(t2('The online service is not available right now.'));
	const next = new P2pLobby({
		name: playerName(),
		identityToken: identityToken(),
		rendezvous,
		iceServers: ICE_SERVERS,
		maxMembers: MAX_TANKS,
	});
	await next.init();
	live = next;
	return next;
}

export function disconnect(): void {
	live?.dispose();
	live = null;
	acted = { room: '', n: 0 };
	level = undefined;
}

/** Test seam: stand on a lobby built some other way, in place of {@link connect}. */
export function useLobby(next: P2pLobby): void {
	disconnect();
	live = next;
}

export function hostLevel(): LevelDef | undefined {
	return level;
}

export function setHostLevel(next: LevelDef | undefined): void {
	level = next;
}

//the room's settings===========================================================

export function encodeSetup(setup: RoomSetup): Record<string, string> {
	return { setup: JSON.stringify(setup) };
}

export function readSetup(room: { data: Readonly<Record<string, string>> } | RoomBrief): RoomSetup | null {
	try {
		const v = JSON.parse(room.data.setup ?? '') as Partial<RoomSetup>;
		if (
			typeof v.mapId !== 'string' ||
			typeof v.levelName !== 'string' ||
			!Number.isInteger(v.timeLimitSec) ||
			!Number.isInteger(v.lives) ||
			(v.mode !== 'last' && v.mode !== 'score') ||
			!Number.isInteger(v.scoreTarget) ||
			!Number.isInteger(v.scoreHp) ||
			!Number.isInteger(v.cpus) ||
			!Number.isInteger(v.cpuLevel)
		)
			return null;
		return v as RoomSetup;
	} catch {
		return null;
	}
}

/** How many CPU tanks fit beside the players in the room. */
export function cpusThatFit(setup: RoomSetup, members: number): number {
	return Math.max(0, Math.min(setup.cpus, MAX_TANKS - members));
}

/** Why the room cannot start, or ''. Untranslated. */
export function startProblem(setup: RoomSetup, members: number): string {
	return members + cpusThatFit(setup, members) < 2 ? t2('A match needs at least two tanks.') : '';
}

//starting======================================================================

function readStart(room: RoomDetail): Start | null {
	try {
		const v = JSON.parse(room.data.start ?? '') as Partial<Start>;
		if (!Number.isInteger(v.n) || !Array.isArray(v.seats) || !v.seats.every((s) => typeof s === 'string'))
			return null;
		return v as Start;
	} catch {
		return null;
	}
}

/** Host: close the room to newcomers and tell every machine which corner is whose. */
export async function announceStart(): Promise<void> {
	const room = live?.room;
	if (!live || !room) return;
	const seats = room.members.map((m) => m.id).slice(0, MAX_TANKS);
	await live.setJoinable(false);
	await live.setRoomData({ start: JSON.stringify({ n: (readStart(room)?.n ?? 0) + 1, seats } satisfies Start) });
}

/** Host: the match is over and the room takes players again. */
export async function reopenRoom(): Promise<void> {
	if (!live?.room || live.room.hostId !== live.self?.id) return;
	await live.setJoinable(true).catch(() => {});
}

function link(l: P2pLobby): MatchLink {
	return {
		selfId: l.self!.id,
		unreliableOk: l.caps.unreliable,
		maxUnreliableBytes: l.caps.maxUnreliableBytes,
		topology: l.caps.topology,
		send: (to, ch, data, reliable) => l.send(to, ch, data, reliable ? 'reliable' : 'unreliable'),
		onMessage: (cb) => l.on('message', (m) => cb(m.from, m.ch, m.data)),
	};
}

export type OnlineMatch = { config: MatchConfig; session: TanksMatchSession };

/**
 * The match the room has just started, once: null when there is no new start, or this machine
 * has no corner in it. A guest's own copy of the config only says which corner is its; the rest,
 * the host's drawn level included, is the host's and arrives through the session.
 */
export function takeStart(): OnlineMatch | null {
	const room = live?.room;
	const self = live?.self;
	if (!live || !room || !self) return null;
	const start = readStart(room);
	const setup = readSetup(room);
	if (!start || !setup) return null;
	if (acted.room === room.id && start.n <= acted.n) return null;
	// A room that takes players is not starting: this is the last match's word, met on the way in.
	if (room.joinable || !start.seats.includes(self.id)) {
		acted = { room: room.id, n: start.n };
		return null;
	}

	const isHost = room.hostId === self.id;
	const cpus = cpusThatFit(setup, start.seats.length);
	const players: PlayerSetup[] = start.seats.map((id, i) => ({
		controllerIndex: id === self.id ? SOLO_CONTROLLER : -1,
		cpu: 0,
		team: i,
		color: i,
	}));
	for (let k = 0; k < cpus; k++) {
		const i = players.length;
		players.push({ controllerIndex: -1, cpu: setup.cpuLevel, team: i, color: i });
	}
	const config: MatchConfig = {
		mapId: setup.mapId,
		level: isHost ? level : undefined,
		players,
		timeLimitSec: setup.timeLimitSec,
		lives: setup.lives,
		seed: isHost ? randomSeed() : undefined,
	};
	const score = scoreRules(setup);
	if (score) config.score = score;
	acted = { room: room.id, n: start.n };
	const session = new MatchSession({
		game: tanksMatchGame,
		link: link(live),
		isHost,
		hostId: room.hostId,
		peerIds: start.seats,
		owners: seatOwners(start.seats, cpus),
		config,
	});
	return { config, session };
}

/** A member's name as the room knows it. */
export function memberName(id: string): string {
	return live?.room?.members.find((m) => m.id === id)?.name ?? '';
}
