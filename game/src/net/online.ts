import { SEAT_COLORS } from '../game/palette';
// Playing with people on other machines: one lobby at a time, the room's settings as room data,
// and the moment a room becomes a match.
//
// There is no game server. The host's page is the room (`netlobby`'s `P2pLobby`), players reach
// it over WebRTC, and `SIGNAL_SERVER` only lists rooms and passes the two descriptions a WebRTC
// connection needs. Each machine brings as many tanks as it has people at its controllers; one
// that brings none watches.
import {
	INPUT_DELAY,
	INTERRUPTED_MS,
	MatchSession,
	UI_MAX_TUNING_FRAMES,
	seatOwners,
	type MatchLink,
} from '@domgame-netkit/netplay';
import { P2pLobby, turnIceServer, type RoomBrief, type RoomDetail } from '@domgame-netkit/netlobby';
import { SignalClient, signalBaseUrl } from '@domgame-netkit/netsignal';
import { randomSeed } from 'utils/rng';
import { t, t2 } from '../i18n';
import { ONLINE_GAME_ID, SIGNAL_SERVER } from '../identity';
import type { LevelDef } from '../game/levels';
import { tanksMatchGame, type TanksMatchSession } from '../game/matchGame';
import { tuningFingerprint } from '../game/tuning';
import { MAX_TANKS, scoreRules, versusTeam, versusTeamProblem, type VersusRules } from '../game/matchSetup';

import type { MatchConfig, PlayerSetup, TanksState } from '../game/types';
import {
	grants,
	issueGrants,
	listenRecovery,
	ticket,
	forgetPreviousRoom,
	reclaim,
	reassign,
	rememberRoom,
	departures,
	DEPARTURES,
	type Departure,
} from './recovery';
export { forgetPreviousRoom } from './recovery';
import { settings } from '../store/settings';
import { fixedRoomKey, onlineIdentity, playerId } from './playerIdentity';
import { syncRoomAddress } from './roomAddress';

/** Public STUN: it tells two players behind home routers their own outside address. */
const STUN: RTCIceServer = { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] };

function iceServers(): RTCIceServer[] {
	const turn = turnIceServer(settings.get().online.turn);
	return turn ? [STUN, turn] : [STUN];
}

/** This player has set a TURN relay of their own. */
export function hasTurn(): boolean {
	return turnIceServer(settings.get().online.turn) !== null;
}

/** Check the data channel used by the room before contacting the listing server. */
export function canPlayOnline(): boolean {
	if (!P2pLobby.supported()) return false;
	let pc: RTCPeerConnection | undefined;
	try {
		pc = new RTCPeerConnection();
		pc.createDataChannel('lobby', { negotiated: true, id: 0, ordered: true });
		return true;
	} catch (err) {
		console.warn('Could not initialize a WebRTC data channel', err);
		return false;
	} finally {
		pc?.close();
	}
}

/** What the host decides for the room. Kept short: it is listed with the room. */
export type RoomSetup = VersusRules & {
	mapId: string;
	/** The name of the host's drawn level, when one is chosen instead of a generated arena. */
	levelName: string;
	timeLimitSec: number;
	lives: number;
	cpus: number;
	cpuLevel: number;
	cpuSeats?: CpuSeat[];
	/** Frames the other machines' input is predicted for; 0 waits for it, {@link AUTO_ROLLBACK} adjusts itself. */
	rollback: number;
	/** Send input as datagrams too, where the connection can. Input always goes reliably as well. */
	udp: boolean;
	/** Frames between a press and its effect; 0 lets the host's machine choose and keep choosing. */
	delay: number;
	/** Seconds a player who dropped off the network is waited for: one of {@link WAITS}. */
	wait: number;
	recovery?: boolean;
	departure?: Departure;
};

/** What a host may set {@link RoomSetup.wait} to (owner, 2026-12-15: 10 unless the host says otherwise). */
export const WAITS: readonly number[] = [5, 10, 15, 20, 30];
const DEFAULT_WAIT = 10;

/** {@link RoomSetup.rollback}: the host's machine chooses, and keeps choosing. */
export const AUTO_ROLLBACK = -1;

/** How the room's match travels, unless the host changes it. */
export const NET_DEFAULTS = {
	rollback: AUTO_ROLLBACK,
	udp: true,
	delay: 0,
	wait: DEFAULT_WAIT,
	recovery: false,
	departure: 'idle',
} as const;

/** The delays and predictions a host may choose by hand, in frames. */
export const FRAME_CHOICES = Array.from({ length: UI_MAX_TUNING_FRAMES }, (_, k) => k + 1);

/** Machines a room holds: the players', and some that watch or wait for the next match. **tuning** */
export const MAX_MACHINES = 8;

/** The prediction an automatic match starts on, before the first measurement moves it. **tuning** */
export const ROLLBACK_START = 6;

/**
 * One player seated on one machine, as it travels in that machine's member data. `c` is the
 * controller on its own machine (meaningless anywhere else); `n` is what that machine calls them —
 * their control profile name. Ready and color travel with the seat.
 */
export type CpuSeat = { level: number; color?: number; team?: number };
export type SeatData = { c: number; n: string; color?: number; ready?: boolean; team?: number };

/** The longest player name the room passes on; a longer one is cut. */
const MAX_SEAT_NAME = 16;

/** A player as everyone online sees them: the machine's name, a dash, the player's own — "PCA-P1", "PCA-Peter". */
export function onlineName(machine: string, player: string): string {
	return `${machine}-${player}`;
}

/** A seat anywhere in the room, with what the join screen needs to draw it. */
export type RoomSeat = {
	/** `${memberId}#${controller}`: one controller drives at most one seat on its machine. */
	id: string;
	memberId: string;
	memberName: string;
	/** {@link onlineName}: what every machine calls this player. */
	name: string;
	controllerIndex: number;
	color?: number;
	team?: number;
	ready: boolean;
	/** On this machine: its controller is one of ours. */
	local: boolean;
	/** Its position among its own machine's seats; 0 is that machine's first player. */
	index: number;
};

/**
 * The match the room is playing, from the host's word that it begins until the host is back in the
 * room. `machines` are those taking part, the ones that only watch included; `seats` is who has
 * which corner — machine, controller, name.
 */
export type RoomMatch = {
	id: string;
	machines: string[];
	seats: { m: string; c: number; name: string; color?: number; team?: number }[];
	cpuSeats?: CpuSeat[];
};

/** Which of the online screens a machine is on. Only those on `join` when a match starts are in it. */
export type Whereabouts = 'join' | 'match';

let live: P2pLobby | null = null;
/** The members of the room who are out of contact, their place kept. */
const away = new Set<string>();
/** Names the newest {@link connect}: one that was overtaken while it waited installs nothing. */
let connection = 0;
/** The newest match this machine has heard begin, so returning to the room does not start it again. */
let heard = '';
/** The match this machine is in, from {@link takeStart} until its screen closes. */
let running: TanksMatchSession | null = null;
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
let linkedServer: string | undefined;

export function useInviteServer(server?: string): void {
	linkedServer = server;
}

export function signalServer(): string {
	return linkedServer ?? signalBaseUrl(settings.get().online.server) ?? SIGNAL_SERVER;
}

/** Which rooms are ours. Machines with different balance numbers would play different games, so they never meet. */
export function gameKey(): string {
	return `${ONLINE_GAME_ID}.${tuningFingerprint()}`;
}

/** No member names, recovery tokens, notices or local controller IDs belong on the public list. */
export function publicSummary(data: Readonly<Record<string, string>>): Record<string, string> {
	const result: Record<string, string> = {};
	if (data.setup && data.setup.length <= 512) result.setup = data.setup;
	if (data.match) result.playing = '1';
	if (data.closed) result.closed = '1';
	result.players = data.players ?? '0';
	return result;
}

async function stand(rendezvous?: SignalClient): Promise<P2pLobby | null> {
	const mine = connection;
	const { id, token } = await onlineIdentity(rendezvous);
	if (mine !== connection) return null;
	const next = new P2pLobby({
		name: playerName(),
		identityToken: token,
		rejectHostIdentity: true,
		game: gameKey(),
		rendezvous,
		iceServers,
		maxMembers: MAX_MACHINES,
		listedData: (data) => ({ ...publicSummary(data), ...(id ? { hostPlayerId: id } : {}) }),
		resumeMs: () => ((live?.room && readSetup(live.room)?.wait) || DEFAULT_WAIT) * 1000,
	});
	try {
		await next.init();
	} catch (err) {
		next.dispose();
		if (mine !== connection) return null;
		throw err;
	}
	if (mine !== connection) {
		next.dispose();
		return null;
	}
	install(next);
	return next;
}

function install(next: P2pLobby): void {
	live = next;
	listenRecovery(next, signalServer, () => !!(next.room && readSetup(next.room)?.recovery));
	next.on('roomDataChanged', () => {
		rememberGuest(next);
		syncRoomAddress(next, signalServer());
	});
	next.on('hostChanged', () => syncRoomAddress(next, signalServer()));
	next.on('peerState', ({ id, state }) => {
		if (state === 'unstable') away.add(id);
		else away.delete(id);
	});
	next.on('memberLeave', ({ id }) => away.delete(id));
	next.on('roomClosed', () => {
		away.clear();
		syncRoomAddress(null, signalServer());
	});
}

/** This member dropped off the network and is being waited for. Said by the lobby's `peerState`. */
export function isAway(id: string): boolean {
	return away.has(id);
}

/**
 * Reach the signalling server and stand ready to list, open or join a room. Null when another
 * connection was asked for in the meantime.
 */
export async function connect(): Promise<P2pLobby | null> {
	disconnect();
	const mine = connection;
	const key = await fixedRoomKey();
	if (mine !== connection) return null;
	const rendezvous = new SignalClient(signalServer(), gameKey(), { fixedRoomKey: key });
	const health = await rendezvous.health().catch(() => null);
	if (mine !== connection) return null;
	if (!health?.ok) throw new Error(t2('The online service is not available right now.'));
	return stand(rendezvous);
}

/** Stand ready with no server: rooms are listed nowhere, and players pass invites along by hand. */
export async function connectManually(): Promise<P2pLobby | null> {
	disconnect();
	return stand();
}

export function disconnect(): void {
	connection++;
	grants.clear();
	continuation = undefined;
	if (live?.room) syncRoomAddress(null, signalServer());
	live?.dispose();
	live = null;
	away.clear();
	heard = '';
	level = undefined;
}

/** Test seam: stand on a lobby built some other way, in place of {@link connect}. */
export function useLobby(next: P2pLobby): void {
	disconnect();
	install(next);
}

export function activeSession(): TanksMatchSession | null {
	return running;
}

/** The match screen is done with its session. */
export function sessionClosed(session: TanksMatchSession): void {
	if (running === session) running = null;
}

export function hostLevel(): LevelDef | undefined {
	return level;
}

export function setHostLevel(next: LevelDef | undefined): void {
	level = next;
}

//the room's settings===========================================================

function readColor(value: unknown): number | undefined {
	return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < SEAT_COLORS.length
		? value
		: undefined;
}

function readTeam(value: unknown): number | undefined {
	return value === 0 || value === 1 ? value : undefined;
}

function readCpuSeats(value: unknown): CpuSeat[] | undefined {
	if (!Array.isArray(value)) return undefined;
	return value.slice(0, MAX_TANKS - 1).map((seat) => ({
		level: [1, 2, 3].includes(seat?.level) ? seat.level : 2,
		color: readColor(seat?.color),
		team: readTeam(seat?.team),
	}));
}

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
			(v.teams !== undefined && v.teams !== 0 && v.teams !== 2) ||
			!Number.isInteger(v.scoreTarget) ||
			!Number.isInteger(v.scoreHp) ||
			!Number.isInteger(v.cpus) ||
			!Number.isInteger(v.cpuLevel) ||
			!Number.isInteger(v.rollback) ||
			v.rollback! < AUTO_ROLLBACK ||
			typeof v.udp !== 'boolean' ||
			!Number.isInteger(v.delay) ||
			v.delay! < 0 ||
			(v.recovery !== undefined && typeof v.recovery !== 'boolean') ||
			(v.departure !== undefined && !DEPARTURES.includes(v.departure)) ||
			!WAITS.includes(v.wait!)
		)
			return null;
		if (v.cpuSeats !== undefined) v.cpuSeats = readCpuSeats(v.cpuSeats);
		if (v.departure && !departures(v.mode).includes(v.departure)) v.departure = 'idle';
		return v as RoomSetup;
	} catch {
		return null;
	}
}

/** Host: change some of the room's settings. Everyone, the host included, reads them back from the room. */
export function writeSetup(patch: Partial<RoomSetup>): void {
	const setup = live?.room && readSetup(live.room);
	if (!setup || !isHostHere() || countdownRunning() || roomMatch(live?.room)) return;
	void live!.setRoomData(encodeSetup({ ...setup, ...patch })).catch(() => {});
}

/** How many CPU tanks fit beside the players in the room. */
export function cpusThatFit(setup: RoomSetup, players: number): number {
	return Math.max(0, Math.min(setup.cpus, MAX_TANKS - players));
}

/** Why the room cannot start with this many players, or ''. Untranslated. */
export function startProblem(setup: RoomSetup, players: number): string {
	if (players > MAX_TANKS) return t2('Too many players: an arena has four corners.');
	return players + cpusThatFit(setup, players) < 2 ? t2('A match needs at least two tanks.') : '';
}

//who plays=====================================================================
// Every machine seats its own people, in the order they pressed fire, in its own member data —
// the only data it may write. Who is P1 across the room is the order the host saw the seats
// appear in (`order`, room data): the first to press anywhere is P1. A machine that seats nobody
// watches.

export function isHostHere(): boolean {
	return !!live?.room && live.room.hostId === live.self?.id;
}

/** Tell the room which screen this machine is on. It seats nobody anywhere until it says so again. */
export function setWhereabouts(at: Whereabouts): void {
	if (at === 'join' && live) rememberGuest(live);
	void live
		?.setSelfData({ at, playerId: playerId() ?? null, seats: null, load: at === 'match' ? '0' : null })
		.catch(() => {});
}

export function whereabouts(member: { data: Readonly<Record<string, string>> }): Whereabouts {
	return member.data.at === 'match' ? 'match' : 'join';
}

function parseSeats(raw: string | undefined): SeatData[] {
	try {
		const v = JSON.parse(raw ?? '[]') as unknown;
		if (!Array.isArray(v)) return [];
		const out: SeatData[] = [];
		for (const s of v as Partial<SeatData>[]) {
			if (!Number.isInteger(s?.c) || out.some((o) => o.c === s.c)) continue;
			const n = typeof s.n === 'string' && s.n.trim() ? s.n.trim().slice(0, MAX_SEAT_NAME) : `P${out.length + 1}`;
			if (
				out.push({
					c: s.c!,
					n,
					...(s.color === undefined ? {} : { color: readColor(s.color) }),
					...(readTeam(s.team) === undefined ? {} : { team: readTeam(s.team) }),
					...(s.ready === undefined ? {} : { ready: s.ready === true }),
				}) >= MAX_TANKS
			)
				break;
		}
		return out;
	} catch {
		return [];
	}
}

function readOrder(room: RoomDetail): string[] {
	try {
		const v = JSON.parse(room.data.order ?? '[]') as unknown;
		return Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string') : [];
	} catch {
		return [];
	}
}

/** This machine's seats, in the order its controllers joined. */
export function writeMySeats(seats: readonly SeatData[]): void {
	void live?.setSelfData({ seats: JSON.stringify(seats) }).catch(() => {});
}

/**
 * Every seat in the room, P1 first: the ones the host has seen, in the order it saw them, then any
 * it has not seen yet in member order. Not capped — a seat past `MAX_TANKS` has no corner.
 */
export function roomSeats(): RoomSeat[] {
	const room = live?.room;
	if (!room) return [];
	const all = room.members.flatMap((m) =>
		parseSeats(m.data.seats).map((s, index): RoomSeat => ({
			id: `${m.id}#${s.c}`,
			memberId: m.id,
			memberName: m.name,
			name: onlineName(m.name, s.n),
			controllerIndex: s.c,
			color: s.color,
			team: s.team,
			ready: s.ready !== false,
			local: m.id === live!.self?.id,
			index,
		}))
	);
	const order = readOrder(room);
	const rank = (s: RoomSeat): number => {
		const at = order.indexOf(s.id);
		return at < 0 ? order.length + all.indexOf(s) : at;
	};
	return all.sort((a, b) => rank(a) - rank(b));
}

/** Host: write down any seat it has not seen before as the next player, and forget the ones gone. */
export function syncOrder(): void {
	const room = live?.room;
	if (!room || !isHostHere()) return;
	const ids = roomSeats().map((s) => s.id);
	const order = readOrder(room);
	const next = [...order.filter((id) => ids.includes(id)), ...ids.filter((id) => !order.includes(id))];
	if (next.join() === order.join()) return;
	void live!.setRoomData({ order: JSON.stringify(next) }).catch(() => {});
}

/** How many more players may sit down, on this machine or any other. */
export function seatsLeft(): number {
	return Math.max(0, MAX_TANKS - roomSeats().length);
}

/** This machine's controllers that sat down as somebody elsewhere took the last corner: the host saw that one first. */
export function seatsTooLate(): number[] {
	const room = live?.room;
	if (!room) return [];
	const late = new Set(readOrder(room).slice(MAX_TANKS));
	return roomSeats()
		.filter((s) => s.local && late.has(s.id))
		.map((s) => s.controllerIndex);
}

/** The machines on the join screen that nobody plays on: they watch. */
export function watchers(): string[] {
	const playing = new Set(roomSeats().map((s) => s.memberId));
	return (live?.room?.members ?? [])
		.filter((m) => whereabouts(m) === 'join' && !playing.has(m.id))
		.map((m) => m.name);
}

/**
 * Why the host cannot start yet, or '' once somebody has joined and everybody who has is in contact.
 * Translated: it names a player.
 */
export function joinProblem(setup: RoomSetup): string {
	const seats = roomSeats();
	if (!seats.length) return t('Nobody has joined yet.');
	const late = seats.find((s) => isAway(s.memberId));
	if (late) return t('Waiting for {{who}}…', { who: late.name });
	if (seats.some((s) => !s.ready || (setup.teams === 2 && s.team === undefined))) return t('Waiting for players to confirm.');
	const problem =
		startProblem(setup, seats.length) ||
		versusTeamProblem(setup, [
			...seats.map((s) => s.team),
			...Array.from({ length: cpusThatFit(setup, seats.length) }, (_, i) => setup.cpuSeats?.[i]?.team),
		]);
	return problem && t(problem);
}

/** Host: tell every machine the countdown runs (`on`), or that it stopped. */
export function setCountdown(on: boolean): void {
	const room = live?.room;
	if (!room || !isHostHere() || (room.data.go === '1') === on) return;
	void live!.setRoomData({ go: on ? '1' : null }).catch(() => {});
}

export function countdownRunning(): boolean {
	return live?.room?.data.go === '1';
}

//starting======================================================================

/** The match the room is playing, or null between matches. */
export function roomMatch(room: { data: Readonly<Record<string, string>> } | null | undefined): RoomMatch | null {
	try {
		const v = JSON.parse(room?.data.match ?? '') as Partial<RoomMatch>;
		if (
			typeof v.id !== 'string' ||
			!Array.isArray(v.machines) ||
			!v.machines.every((m) => typeof m === 'string') ||
			!Array.isArray(v.seats) ||
			!v.seats.every((s) => typeof s?.m === 'string' && Number.isInteger(s.c) && typeof s.name === 'string')
		)
			return null;
		return v as RoomMatch;
	} catch {
		return null;
	}
}

/**
 * Host: tell every machine that the match begins and which corner is whose, P1 first. The machines
 * on the join screen are in it; anyone who arrives meanwhile waits for the next one.
 */
export async function announceStart(): Promise<void> {
	const room = live?.room;
	if (!room || !isHostHere()) return;
	const setup = readSetup(room);
	if (!setup || joinProblem(setup)) return;
	const seats = roomSeats()
		.slice(0, MAX_TANKS)
		.map((s) => ({ m: s.memberId, c: s.controllerIndex, name: s.name, color: s.color, team: setup.teams === 2 ? s.team : undefined }));
	const machines = room.members
		.filter((m) => whereabouts(m) === 'join' && (!room.data.noWatch || m.isHost || seats.some((s) => s.m === m.id)))
		.map((m) => m.id);
	grants.clear();
	const match: RoomMatch = { id: crypto.randomUUID().slice(0, 8), machines, seats, cpuSeats: setup.cpuSeats };
	await live!.setRoomData({ match: JSON.stringify(match), go: null });
}

export async function replayMatch(): Promise<boolean> {
	const l = live,
		room = l?.room,
		match = roomMatch(room);
	if (!isHostHere() || !l || !room || !match) return false;
	const machines = match.machines.filter(
		(id) => !isAway(id) && room.members.some((m) => m.id === id && whereabouts(m) === 'match')
	);
	if (!machines.includes(room.hostId) || match.seats.some((s) => !machines.includes(s.m))) return false;
	grants.clear();
	await l.setRoomData({ match: JSON.stringify({ ...match, id: crypto.randomUUID().slice(0, 8), machines }) });
	return true;
}

/** Host: no match is running any more. Whoever is still in one goes back to the room. */
export async function endMatch(): Promise<void> {
	if (!isHostHere()) return;
	continuation = undefined;
	grants.clear();
	await live!.setRoomData({ match: null, go: null });
}

function link(l: P2pLobby, udp: boolean): MatchLink {
	return {
		selfId: l.self!.id,
		unreliableOk: udp && l.caps.unreliable,
		maxUnreliableBytes: l.caps.maxUnreliableBytes,
		topology: l.caps.topology,
		send: (to, ch, data, reliable) => l.send(to, ch, data, reliable ? 'reliable' : 'unreliable'),
		onMessage: (cb) => l.on('message', (m) => cb(m.from, m.ch, m.data)),
	};
}

export type OnlineMatch = { config: MatchConfig; session: TanksMatchSession };

/**
 * The match the room has just started, once: null when there is no new one, or this machine is
 * not in it. A guest's own copy of the config only says which corners are its, and which of its
 * controllers drives each; the rest, the host's drawn level included, is the host's and arrives
 * through the session.
 */
export function takeStart(): OnlineMatch | null {
	const room = live?.room;
	const self = live?.self;
	if (!live || !room || !self) return null;
	const start = roomMatch(room);
	const setup = readSetup(room);
	if (!start || !setup || start.id === heard) return null;
	heard = start.id;
	if (!start.machines.includes(self.id)) {
		if (setup.recovery) reclaim(live, signalServer());
		return null;
	}
	if (room.hostId === self.id && setup.recovery && setup.departure !== 'remove' && live.listed !== null)
		issueGrants(live, start);

	const isHost = room.hostId === self.id;
	const cpus = cpusThatFit(setup, start.seats.length);
	const players: PlayerSetup[] = start.seats.map((s, i) => ({
		controllerIndex: s.m === self.id ? s.c : -1,
		name: s.name,
		cpu: 0,
		team: versusTeam(setup, i, s.team),
		color: readColor(s.color) ?? i,
	}));
	for (let k = 0; k < cpus; k++) {
		const i = players.length;
		const cpu = readCpuSeats(start.cpuSeats)?.[k];
		players.push({ controllerIndex: -1, cpu: cpu?.level ?? setup.cpuLevel, team: versusTeam(setup, i, cpu?.team), color: cpu?.color ?? i });
	}
	const config: MatchConfig = {
		mapId: setup.mapId,
		level: isHost ? level : undefined,
		players,
		timeLimitSec: setup.timeLimitSec,
		lives: setup.lives,
		teamVersus: setup.teams === 2,
		seed: isHost ? (continuation?.id === start.id ? continuation.seed : randomSeed()) : undefined,
	};
	const score = scoreRules(setup);
	if (score) config.score = score;
	setWhereabouts('match');
	const session = new MatchSession({
		game: tanksMatchGame,
		link: link(live, setup.udp),
		isHost,
		hostId: room.hostId,
		peerIds: start.machines,
		owners: seatOwners(
			start.seats.map((s) => s.m),
			cpus
		).map((m) => (m && start.machines.includes(m) ? m : null)),
		config,
		initialTuning: {
			inputDelay: setup.delay || INPUT_DELAY,
			rollbackFrames: setup.rollback === AUTO_ROLLBACK ? ROLLBACK_START : setup.rollback,
		},
		autoTuning: { delay: setup.delay === 0, rollback: setup.rollback === AUTO_ROLLBACK },
		peerTimeoutMs: INTERRUPTED_MS + setup.wait * 1000,
	});
	running = session;
	return { config, session };
}

/** A member's name as the room knows it. */
export function memberName(id: string): string {
	return live?.room?.members.find((m) => m.id === id)?.name ?? '';
}

export function previousRoomId(): string | undefined {
	return ticket(signalServer())?.id;
}

function rememberGuest(l: P2pLobby): void {
	if (!l.room || l.room.hostId === l.self?.id) return;
	const server = signalServer();
	const prev = ticket(server);
	if (readSetup(l.room)?.recovery) {
		if (prev?.id !== l.room.id || (!roomMatch(l.room) && prev.token)) rememberRoom(server, l.room.id);
	} else if (prev?.id === l.room.id) forgetPreviousRoom();
}

// Refresh the start barrier with the new set of peers, then publish the host's
// existing state via the same checkpoint path used for a live state load.
let continuation: { id: string; seed: string; state: TanksState } | undefined;
export function consumeContinuation(): TanksState | undefined {
	if (continuation?.id !== heard) return;
	const state = continuation.state;
	continuation = undefined;
	return state;
}

export function acceptReturn(config: MatchConfig, state: TanksState): void {
	const l = live;
	const room = l?.room;
	const match = roomMatch(room);
	if (!l || !room || !match || !isHostHere() || !config.seed || continuation || !readSetup(room)?.recovery) return;
	const members = room.members
		.filter((m) => !match.machines.includes(m.id) || whereabouts(m) === 'match')
		.map((m) => m.id);
	const pair = grants.next(members, match);
	if (!pair || room.members.some((m) => m.id === pair[0])) return;
	const [old, id] = pair;
	const next = reassign(match, members, old, id);
	const copy = structuredClone(state);
	match.seats.forEach((s, i) => {
		if (s.m === old) delete copy.tanks[i]!.autopilot;
	});
	continuation = { id: next.id, seed: config.seed, state: copy };
	void l
		.setRoomData({ match: JSON.stringify(next) })
		.then(() => grants.revoke(old))
		.catch(() => {
			if (continuation?.id === next.id) continuation = undefined;
		});
}
