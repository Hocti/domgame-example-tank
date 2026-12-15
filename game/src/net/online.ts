// Playing with people on other machines: one lobby at a time, the room's settings as room data,
// and the moment a room becomes a match.
//
// There is no game server. The host's page is the room (`netlobby`'s `P2pLobby`), players reach
// it over WebRTC, and `SIGNAL_SERVER` only lists rooms and passes the two descriptions a WebRTC
// connection needs. Each machine brings as many tanks as it has people at its controllers.
import { INPUT_DELAY, MatchSession, seatOwners, type MatchLink } from '@domgame-netkit/netplay';
import { P2pLobby, turnIceServer, type Rendezvous, type RoomBrief, type RoomDetail } from '@domgame-netkit/netlobby';
import { SignalClient, signalBaseUrl } from '@domgame-netkit/netsignal';
import { randomSeed } from 'utils/rng';
import { t, t2 } from '../i18n';
import { ONLINE_GAME_ID, SIGNAL_SERVER } from '../identity';
import type { LevelDef } from '../game/levels';
import { tanksMatchGame, type TanksMatchSession } from '../game/matchGame';
import { tuningFingerprint } from '../game/tuning';
import { MAX_TANKS, scoreRules, type VersusRules } from '../game/matchSetup';
import type { MatchConfig, PlayerSetup } from '../game/types';
import { settings } from '../store/settings';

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

/** What the host decides for the room. Kept short: it is listed with the room. */
export type RoomSetup = VersusRules & {
	mapId: string;
	/** The name of the host's drawn level, when one is chosen instead of a generated arena. */
	levelName: string;
	timeLimitSec: number;
	lives: number;
	cpus: number;
	cpuLevel: number;
	/** Predict the other machines' input instead of waiting for it. */
	rollback: boolean;
	/** Send input as datagrams too, where the connection can. Input always goes reliably as well. */
	udp: boolean;
	/** Frames between a press and its effect; 0 lets the host's machine choose and keep choosing. */
	delay: number;
};

/** How the room's match travels, unless the host changes it. */
export const NET_DEFAULTS = { rollback: true, udp: true, delay: 0 } as const;

/** The input delays a host may choose by hand. **tuning** */
export const DELAYS = [1, 2, 3, 4, 5, 6, 8, 10];

/** The prediction a match with rollback starts on, before the first measurement moves it. **tuning** */
const ROLLBACK_START = 6;

/**
 * One player seated on one machine, as it travels in that machine's member data. `c` is the
 * controller on its own machine (meaningless anywhere else); `r` is whether they said ready;
 * `n` is what that machine calls them — their own name, or P1, P2… by its join order.
 */
export type SeatData = { c: number; r: boolean; n: string };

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
	ready: boolean;
	/** On this machine: its controller is one of ours. */
	local: boolean;
	/** Its position among its own machine's seats; 0 is that machine's first player. */
	index: number;
};

/** The host's word that a match begins: who has which corner — machine, controller, name. `n` tells one start from the next. */
type Start = { n: number; seats: { m: string; c: number; name: string }[] };

/** Where the room is: `room` while the host sets it up, `join` while every machine says who plays. */
export type RoomPhase = 'room' | 'join';

let live: P2pLobby | null = null;
/** Names the newest {@link connect}: one that was overtaken while it waited installs nothing. */
let connection = 0;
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

/** Which rooms are ours. Machines with different balance numbers would play different games, so they never meet. */
function gameKey(): string {
	return `${ONLINE_GAME_ID}.${tuningFingerprint()}`;
}

async function stand(rendezvous?: Rendezvous): Promise<P2pLobby | null> {
	const mine = connection;
	const next = new P2pLobby({
		name: playerName(),
		identityToken: identityToken(),
		game: gameKey(),
		rendezvous,
		iceServers,
		maxMembers: MAX_TANKS,
	});
	await next.init();
	if (mine !== connection) {
		next.dispose();
		return null;
	}
	live = next;
	return next;
}

/**
 * Reach the signalling server and stand ready to list, open or join a room. Null when another
 * connection was asked for in the meantime.
 */
export async function connect(): Promise<P2pLobby | null> {
	disconnect();
	const mine = connection;
	const rendezvous = new SignalClient(signalServer(), gameKey());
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
			!Number.isInteger(v.cpuLevel) ||
			typeof v.rollback !== 'boolean' ||
			typeof v.udp !== 'boolean' ||
			!Number.isInteger(v.delay) ||
			v.delay! < 0
		)
			return null;
		return v as RoomSetup;
	} catch {
		return null;
	}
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
// appear in (`order`, room data): the first to press anywhere is P1.

export function readPhase(room: { data: Readonly<Record<string, string>> }): RoomPhase {
	return room.data.phase === 'join' ? 'join' : 'room';
}

/** Host: every machine to the join screen, with nobody seated yet. */
export async function openJoin(): Promise<void> {
	if (!isHostHere()) return;
	await live!.setRoomData({ phase: 'join', order: '[]', go: null });
}

/** Host: everybody back to the room's settings. */
export async function closeJoin(): Promise<void> {
	if (!isHostHere()) return;
	await live!.setRoomData({ phase: 'room', go: null });
}

function isHostHere(): boolean {
	return !!live?.room && live.room.hostId === live.self?.id;
}

function parseSeats(raw: string | undefined): SeatData[] {
	try {
		const v = JSON.parse(raw ?? '[]') as unknown;
		if (!Array.isArray(v)) return [];
		const out: SeatData[] = [];
		for (const s of v as Partial<SeatData>[]) {
			if (!Number.isInteger(s?.c) || out.some((o) => o.c === s.c)) continue;
			const n = typeof s.n === 'string' && s.n.trim() ? s.n.trim().slice(0, MAX_SEAT_NAME) : `P${out.length + 1}`;
			if (out.push({ c: s.c!, r: s.r === true, n }) >= MAX_TANKS) break;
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
			ready: s.r,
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

/**
 * How many more players this machine may seat: the corners nobody has taken, less one kept for
 * every other machine that has not seated anyone yet, so nobody is left without a tank.
 */
export function seatsLeftHere(): number {
	const room = live?.room;
	const self = live?.self;
	if (!room || !self) return 0;
	let taken = 0;
	for (const m of room.members) {
		const n = parseSeats(m.data.seats).length;
		if (m.id === self.id) taken += n;
		else taken += Math.max(1, n);
	}
	return Math.max(0, MAX_TANKS - taken);
}

/**
 * Why the room cannot go yet, or '' once every machine has seated somebody and everybody seated
 * is ready. Translated: it names a player.
 */
export function joinProblem(setup: RoomSetup): string {
	const room = live?.room;
	if (!room) return '';
	const seats = roomSeats();
	for (const m of room.members) {
		const mine = seats.filter((s) => s.memberId === m.id);
		if (mine.length === 0 || mine.some((s) => !s.ready)) return t('Waiting for {{who}}…', { who: m.name });
	}
	const problem = startProblem(setup, seats.length);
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

function readStart(room: RoomDetail): Start | null {
	try {
		const v = JSON.parse(room.data.start ?? '') as Partial<Start>;
		if (
			!Number.isInteger(v.n) ||
			!Array.isArray(v.seats) ||
			!v.seats.every((s) => typeof s?.m === 'string' && Number.isInteger(s.c) && typeof s.name === 'string')
		)
			return null;
		return v as Start;
	} catch {
		return null;
	}
}

/**
 * Host: close the room to newcomers and tell every machine which corner is whose, P1 first.
 * The room goes back to its settings at the same time, so a machine back from the match lands there.
 */
export async function announceStart(): Promise<void> {
	const room = live?.room;
	if (!live || !room) return;
	const seats = roomSeats()
		.slice(0, MAX_TANKS)
		.map((s) => ({ m: s.memberId, c: s.controllerIndex, name: s.name }));
	await live.setJoinable(false);
	await live.setRoomData({
		start: JSON.stringify({ n: (readStart(room)?.n ?? 0) + 1, seats } satisfies Start),
		phase: 'room',
		go: null,
	});
}

/** Host: the match is over (or never began) and the room takes players again, on its settings. */
export async function reopenRoom(): Promise<void> {
	if (!isHostHere()) return;
	await live!.setJoinable(true).catch(() => {});
	if (readPhase(live!.room!) !== 'room') await closeJoin().catch(() => {});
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
 * The match the room has just started, once: null when there is no new start, or this machine
 * has no corner in it. A guest's own copy of the config only says which corners are its, and
 * which of its controllers drives each; the rest, the host's drawn level included, is the host's
 * and arrives through the session.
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
	if (room.joinable || !start.seats.some((s) => s.m === self.id)) {
		acted = { room: room.id, n: start.n };
		return null;
	}

	const isHost = room.hostId === self.id;
	const cpus = cpusThatFit(setup, start.seats.length);
	const players: PlayerSetup[] = start.seats.map((s, i) => ({
		controllerIndex: s.m === self.id ? s.c : -1,
		name: s.name,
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
		link: link(live, setup.udp),
		isHost,
		hostId: room.hostId,
		peerIds: [...new Set(start.seats.map((s) => s.m))],
		owners: seatOwners(
			start.seats.map((s) => s.m),
			cpus
		),
		config,
		initialTuning: {
			inputDelay: setup.delay || INPUT_DELAY,
			rollbackFrames: setup.rollback ? ROLLBACK_START : 0,
		},
		autoTuning: { delay: setup.delay === 0, rollback: setup.rollback },
	});
	return { config, session };
}

/** A member's name as the room knows it. */
export function memberName(id: string): string {
	return live?.room?.members.find((m) => m.id === id)?.name ?? '';
}
