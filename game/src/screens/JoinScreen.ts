import {
	AlertPanel,
	register,
	html,
	renderKeyText,
	glyphCtxForPlayer,
	hintGlyphCtx,
	hintPlayerIndex,
	isTouchOnly,
	onHintsChanged,
	UIMaster,
} from 'domgameui';
import {
	CANCEL,
	ControlWrap,
	ControllerId,
	GamepadMaster,
	PAUSE,
	LR,
	UIInputMode,
	YES,
	type Input,
	type InputGroup,
} from 'controlwrap';
import type { LeaveReason } from '@domgame-netkit/netlobby';
import { isMobileDevice } from 'platform_env';
import { sfx } from '../audio/sfx';
import { hiddenNow } from '../clock';
import { t } from '../i18n';
import { icon } from '../icons';
import { nav } from '../app';
import { MAX_TANKS, campaignConfig, scoreRules, versusConfig, versusProblem, versusSeats, versusTeam, versusTeamProblem } from '../game/matchSetup';
import { stageStarts } from '../store/campaign';
import { settings } from '../store/settings';
import { SEAT_COLORS, seatCss } from '../game/palette';
import { SOLO_CONTROLLER } from '../game/types';
import { touchControlsOn } from '../components/TouchControls';
import {
	announceStart,
	countdownRunning,
	cpusThatFit,
	endMatch,
	hostLevel,
	isAway,
	isHostHere,
	joinProblem,
	lobby,
	readSetup,
	roomMatch,
	roomSeats,
	seatsLeft,
	seatsTooLate,
	setCountdown,
	setWhereabouts,
	syncOrder,
	takeStart,
	watchers,
	writeMySeats,
	writeSetup,
} from '../net/online';
import { askToLeaveRoom, openRoomPanel } from '../net/roomPanel';
import { manageRoom } from './manageRoom';
import { ChoicePanel, type Choice } from './ChoicePanel';
import { JoinRoster } from './joinRoster';
import { CPU_NAMES, roomOverText, seatName, tapped } from './labels';
import { localName, profileName } from './controlProfileMenu';
import { inviteFriend } from './manualConnect';
import { MatchRulesPanel, livesLabel, mapLabel, timeLabel } from './MatchRulesPanel';
import { couchRules, roomRules, type MatchRules, type RulesStore } from './matchRules';
import { INVITE_HELP, invite, inviteLabel, roomFull, roomInvite } from './roomLink';
import { roomPanelLabel } from './roomPanelLabel';
import { modeLabel } from './versusRules';
import { AnimScreen } from './transitions';
import '../components';

/** A campaign stage played by several players at this machine (`settings.campaign.coop`). */
export type CoopSetup = { stage: number; asBoss: boolean };

export type JoinKind = 'couch' | 'coop' | 'online';

/** Seconds between Start and the match, with time to cancel or start immediately. **tuning** */
const START_SECONDS = 3;

/** What one of the four corners shows. `controllerIndex` is −1 for a player on another machine. */
type Slot =
	| { kind: 'empty' }
	| { kind: 'cpu'; level: number; color?: number; team?: number; ordinal: number }
	| { kind: 'player'; controllerIndex: number; name: string; away?: boolean; color?: number; team?: number; ready?: boolean };

/** Who sat down last time, so a rematch does not ask everybody again. Keyed by couch, coop, or the room. */
let remembered: { key: string; joined: number[]; colors: Map<number, number>; teams: Map<number, number> } | null = null;

/** Keep local join order after a controller is replaced during play. */
export function reassignRemembered(from: number, to: number): void {
	if (!remembered || remembered.joined.includes(to)) return;
	const i = remembered.joined.indexOf(from);
	if (i >= 0) {
		remembered.joined[i] = to;
		const color = remembered.colors.get(from);
		if (color !== undefined) remembered.colors.set(to, color);
		const team = remembered.teams.get(from);
		if (team !== undefined) remembered.teams.set(to, team);
	}
}

/** Whether `button` went down this frame on this controller. */
function struck(ip: Input, button: string): boolean {
	const b = ip.button?.[button];
	return !!b && ((b.press && b.just) || b.tap);
}

/** Whether anything at all is held, or has just been tapped, on any controller. */
function anythingDown(ips: InputGroup): boolean {
	return [ips.ui, ips.system, ...Object.values(ips.player)].some(
		(ip) =>
			ip.ui_pressing.length > 0 ||
			ip.ui_tap.length > 0 ||
			Object.values(ip.button ?? {}).some((b) => b.press || b.tap)
	);
}

export class JoinScreen extends AnimScreen {
	static readonly tag = 'app-join';
	static suspendOnExit = false;

	kind: JoinKind = 'couch';
	/** Set for a campaign stage played together: no CPUs, and the stage after. */
	coop?: CoopSetup;
	private roster = new JoinRoster(MAX_TANKS);
	private ready = new Set<number>();
	private colors = new Map<number, number>();
	private teams = new Map<number, number>();
	private pickingTeam = new Set<number>();
	private corners = new Map<number, number>();
	private teamMode = false;
	private handledUi?: Input;
	private pendingCountdownStop = false;
	/** When the match starts, in `performance.now()` time; 0 while nobody has said Start. */
	private startAt = 0;
	private shownSecond = -1;
	private announced = false;
	private armed = true;
	private left = false;
	private overlaid = false;
	private offs: (() => void)[] = [];
	private onPads = () => {
		for (const index of [...this.roster.joined]) if (!this.controllers().includes(index)) this.dropSeat(index);
		this.changed();
	};

	connectedCallback(): void {
		const pads = GamepadMaster.getInstance();
		pads.addListener('add', this.onPads);
		pads.addListener('remove', this.onPads);
		super.connectedCallback();
		// A player who puts the pad down for the touch screen is shown no keys, and the other way round.
		this.offs.push(onHintsChanged(() => this.requestUpdate()));
		if (this.kind !== 'online') {
			this.restore();
			return;
		}
		const l = lobby();
		if (!l?.room) {
			nav.toOnline();
			return;
		}
		const changed = (): void => this.roomChanged();
		this.offs.push(
			l.on('memberJoin', changed),
			l.on('memberLeave', changed),
			l.on('memberDataChanged', changed),
			l.on('roomDataChanged', changed),
			l.on('peerState', changed),
			l.onListed(changed),
			l.on('hostChanged', () => {
				this.takeOver();
				changed();
			}),
			l.on('roomClosed', ({ reason }) => this.closed(reason))
		);
		setWhereabouts('join');
		// The host back here is the match being over.
		if (isHostHere() && roomMatch(l.room)) void endMatch().catch(() => {});
		this.restore();
		this.roomChanged();
	}

	async enterAni(): Promise<void> {
		await super.enterAni();
		const l = lobby();
		// Listed nowhere: an invite is the only way anyone can come.
		if (
			this.kind === 'online' &&
			this.isConnected &&
			isHostHere() &&
			l?.room &&
			!l.caps.listRooms &&
			l.room.members.length < 2
		)
			inviteFriend();
	}

	disconnectedCallback(): void {
		const pads = GamepadMaster.getInstance();
		pads.removeListener('add', this.onPads);
		pads.removeListener('remove', this.onPads);
		for (const off of this.offs.splice(0)) off();
		super.disconnectedCallback();
	}

	getHints() {
		return null;
	}

	wantsGameInput(): boolean {
		return true;
	}

	private online(): boolean {
		return this.kind === 'online';
	}

	private store(): RulesStore | null {
		if (this.kind === 'coop') return null;
		return this.online() ? roomRules : couchRules;
	}

	private rules(): MatchRules | null {
		return this.store()?.rules() ?? null;
	}

	/** The couch, or the room's host: may change the rules, the CPUs, and start. */
	private inCharge(): boolean {
		return !this.online() || isHostHere();
	}

	private rosterKey(): string {
		return this.online() ? `online:${lobby()?.room?.id}` : this.kind;
	}

	private restore(): void {
		this.teamMode = this.rules()?.teams === 2;
		if (remembered?.key !== this.rosterKey()) return;
		for (const c of remembered.joined) {
			if (!this.controllers().includes(c)) continue;
			this.roster.press(c);
			const team = remembered.teams.get(c);
			if (team !== undefined) this.teams.set(c, team);
			if (!this.teamMode || team !== undefined) this.ready.add(c);
			const color = remembered.colors.get(c);
			if (color !== undefined) this.colors.set(c, color);
		}
		this.changed();
	}

	/** Every controller that could join, in the order they are listed: keyboards, gamepads, the touch screen. A phone has the solo seat alone. */
	private controllers(): number[] {
		if (isMobileDevice()) return [SOLO_CONTROLLER];
		const all = ControlWrap.getInstance()
			.getIndexs()
			.filter((i) => ControllerId.isKeyboard(i) || ControllerId.isGamepad(i));
		return touchControlsOn() ? [...all, ControllerId.VIRTUAL] : all;
	}

	/** The seat a controller's press is for: its own, or on a phone the solo seat every controller drives. */
	private seatOf(index: number): number {
		return isMobileDevice() ? SOLO_CONTROLLER : index;
	}

	captureAllInput(ips: InputGroup): boolean {
		// The press that closes a panel over this screen is not a press on this screen.
		if (UIMaster.instance.hasPanel) this.armed = false;
		else if (!this.armed) this.armed = !anythingDown(ips);
		if (!this.armed) {
			this.tick();
			return true;
		}
		this.handledUi = undefined;
		const players = Object.entries(ips.player).map(([key, ip]) => ({
			index: this.seatOf(Number(key)),
			ip,
		}));
		if (this.counting()) {
			const stop = players.find(({ index, ip }) => this.canStop(index) && (struck(ip, 'swap') || CANCEL(ip)));
			if (stop) {
				this.handledUi = ips.ui;
				this.cancelCountdown(stop.index);
				return true;
			}
		}
		for (const { index, ip } of players) {
			if (this.overlaid || UIMaster.instance.hasPanel) break;
			if (struck(ip, 'fire') || YES(ip)) this.confirmAtCursor(index);
			else if (struck(ip, 'swap') || CANCEL(ip)) {
				this.handledUi = ips.ui;
				this.cancel(index);
			} else if (LR(ip)) this.move(index, LR(ip));
			else if (struck(ip, 'gear')) this.start();
			else if (PAUSE(ip)) {
				this.handledUi = ips.ui;
				this.menu(index);
			}
		}
		this.tick();
		return true;
	}

	/** Includes the system keyboard and synthetic cancel from a right-click. */
	captureInput(ip: Input): boolean {
		if (!this.armed || ip === this.handledUi) return true;
		if (PAUSE(ip)) this.menu();
		else if (CANCEL(ip)) this.back();
		return true;
	}

	private ownCorner(index: number, seats = this.seats()): number {
		return seats.findIndex((seat) => seat.kind === 'player' && seat.controllerIndex === index);
	}

	private cursorCorner(index: number): number {
		const seats = this.seats();
		const own = this.ownCorner(index, seats);
		const corner = this.corners.get(index);
		if (corner === undefined || !this.ready.has(index) || !this.canEdit()) return own;
		const slot = seats[corner];
		return slot?.kind === 'cpu' || (!slot && this.canAddCpu()) ? corner : own;
	}

	private move(index: number, step: number): void {
		if (this.counting() || !this.roster.joined.includes(index)) return;
		if (!this.ready.has(index)) {
			if (this.pickingTeam.has(index)) this.cycleTeam(index);
			else this.cycleColor(index, step);
			return;
		}
		if (!this.canEdit()) return;
		const seats = this.seats();
		const own = this.ownCorner(index, seats);
		const stops = Array.from({ length: MAX_TANKS }, (_, k) => k).filter(
			(k) => k === own || seats[k]?.kind === 'cpu' || (!seats[k] && this.canAddCpu())
		);
		const from = stops.indexOf(this.cursorCorner(index));
		const next = stops[(from + step + stops.length) % stops.length];
		if (next === undefined || next === stops[from]) return;
		this.corners.set(index, next);
		sfx('select');
		this.requestUpdate();
	}

	private confirmAtCursor(index: number): void {
		if (this.counting()) return;
		const corner = this.cursorCorner(index);
		if (corner >= 0 && corner !== this.ownCorner(index)) {
			const slot = this.seats()[corner];
			if (slot?.kind === 'cpu') void this.configureCpu(slot.ordinal);
			else if (this.canAddCpu()) {
				this.corners.set(index, this.seats().length);
				this.addCpu();
			}
			return;
		}
		this.press(index);
	}

	private press(index: number): void {
		if (this.left || this.counting() || !this.controllers().includes(index)) return;
		if (this.roster.joined.includes(index)) {
			if (this.ready.has(index)) return;
			if (this.teamMode && !this.pickingTeam.has(index)) {
				this.pickingTeam.add(index);
				sfx('select');
				this.requestUpdate();
				return;
			}
			if (this.teamMode) this.teams.set(index, this.defaultTeam(index));
			this.pickingTeam.delete(index);
			this.ready.add(index);
		} else {
			if ((this.online() && seatsLeft() <= 0) || !this.roster.press(index)) {
				sfx('deny');
				return;
			}
			if (this.coop) this.ready.add(index);
		}
		sfx('click');
		this.changed();
	}

	private cycleColor(index: number, step: number): void {
		if (this.left || this.counting() || this.coop || this.pickingTeam.has(index) || this.ready.has(index) || !this.roster.joined.includes(index))
			return;
		const slot = this.seats().findIndex((seat) => seat.kind === 'player' && seat.controllerIndex === index);
		const color = this.colors.get(index) ?? Math.max(0, slot);
		this.colors.set(index, (color + step + SEAT_COLORS.length) % SEAT_COLORS.length);
		sfx('select');
		this.changed();
	}

	private defaultTeam(index: number): number {
		return this.teams.get(index) ?? Math.max(0, this.ownCorner(index)) % 2;
	}

	private cycleTeam(index: number): void {
		if (this.left || this.counting() || !this.teamMode || !this.pickingTeam.has(index)) return;
		this.teams.set(index, 1 - this.defaultTeam(index));
		sfx('select');
		this.changed();
	}

	private counting(): boolean {
		return this.announced || (this.online() ? countdownRunning() : !!this.startAt);
	}

	private canEdit(): boolean {
		return !this.left && !this.counting() && !!this.store()?.mayEdit();
	}

	private canStop(index?: number): boolean {
		return this.inCharge() || (index === undefined ? this.ready.size > 0 : this.ready.has(index));
	}

	private cancelCountdown(index?: number): boolean {
		if (this.left || this.announced || this.pendingCountdownStop || !this.counting() || !this.canStop(index)) return false;
		const seat = index ?? this.roster.joined.find((c) => this.ready.has(c));
		if (seat !== undefined && !this.coop) {
			this.ready.delete(seat);
			this.corners.delete(seat);
			if (this.teamMode) this.pickingTeam.add(seat);
		}
		this.pendingCountdownStop = this.online();
		if (this.online() && isHostHere()) setCountdown(false);
		this.timeCountdown(false);
		this.changed();
		sfx('back');
		return true;
	}

	private dropSeat(index: number): void {
		this.roster.leave(index);
		this.ready.delete(index);
		this.colors.delete(index);
		this.teams.delete(index);
		this.pickingTeam.delete(index);
		this.corners.delete(index);
	}

	private cancel(index: number): void {
		if (this.counting()) {
			this.cancelCountdown(index);
			return;
		}
		if (this.left) return;
		if (!this.roster.joined.includes(index)) {
			this.back();
			return;
		}
		if (this.cursorCorner(index) !== this.ownCorner(index)) {
			this.corners.delete(index);
			this.requestUpdate();
			return;
		}
		if (this.editSeat(index)) return;
		if (!this.pickingTeam.delete(index)) {
			this.dropSeat(index);
		}
		sfx('back');
		this.changed();
	}

	private editSeat(index: number): boolean {
		if (this.left || this.counting() || this.coop || !this.ready.delete(index)) return false;
		this.corners.delete(index);
		if (this.teamMode) this.pickingTeam.add(index);
		sfx('back');
		this.changed();
		return true;
	}

	private back = (): void => {
		if (this.counting()) {
			this.cancelCountdown();
			return;
		}
		if (this.left) return;
		if (this.online()) {
			askToLeaveRoom();
			return;
		}
		this.left = true;
		remembered = null;
		sfx('back');
		if (this.coop) nav.toCampaign();
		else nav.toMenu();
	};

	private closed(reason: LeaveReason): void {
		if (this.left) return;
		this.left = true;
		remembered = null;
		void AlertPanel.alert(html`${roomOverText(reason)}`)
			.catch(() => {})
			.then(() => nav.toOnline());
	}

	/** The room is this machine's now. A level the last host drew is not on it. */
	private takeOver(): void {
		const room = lobby()?.room;
		if (!isHostHere() || !room || !readSetup(room)?.levelName || hostLevel()) return;
		writeSetup({ levelName: '' });
	}

	/** Online: someone joined, left or sat down — or the host started, or changed the rules. */
	private roomChanged(): void {
		if (this.left) return;
		const room = lobby()?.room;
		const setup = room && readSetup(room);
		if (!room || !setup) return;
		const match = takeStart();
		if (match) {
			this.left = true;
			sfx('go');
			nav.toGame(match.config, { kind: 'online' }, match.session);
			return;
		}
		syncOrder();
		const late = seatsTooLate().filter((c) => this.roster.joined.includes(c));
		if (late.length) {
			for (const c of late) this.dropSeat(c);
			this.changed();
		}
		this.syncTeamMode();
		if (this.problem()) setCountdown(false);
		if (!countdownRunning()) this.pendingCountdownStop = false;
		this.timeCountdown(countdownRunning() && !this.pendingCountdownStop);
		this.requestUpdate();
	}

	private seats(): Slot[] {
		if (this.coop)
			return this.roster.joined.map((c): Slot => ({
				kind: 'player',
				controllerIndex: c,
				name: this.localLabel(c),
			}));
		const rules = this.rules();
		if (!rules) return [];
		let ordinal = -1;
		if (!this.online())
			return versusSeats(this.roster.joined, rules.cpus, rules.cpuLevel).map((seat): Slot => {
				if (seat.kind === 'cpu') return this.cpuSlot(++ordinal, rules);
				if (seat.kind !== 'pad') return { kind: 'empty' };
				return {
					kind: 'player',
					controllerIndex: seat.controllerIndex,
					name: this.localLabel(seat.controllerIndex),
					color: this.colors.get(seat.controllerIndex),
					team: this.teams.get(seat.controllerIndex),
					ready: this.ready.has(seat.controllerIndex),
				};
			});
		const players = roomSeats()
			.slice(0, MAX_TANKS)
			.map((s): Slot => ({
				kind: 'player',
				controllerIndex: s.local ? s.controllerIndex : -1,
				name: s.local ? `${s.memberName}-${this.localLabel(s.controllerIndex)}` : s.name,
				color: s.local ? this.colors.get(s.controllerIndex) : s.color,
				team: s.local ? this.teams.get(s.controllerIndex) : s.team,
				ready: s.local ? this.ready.has(s.controllerIndex) : s.ready,
				away: isAway(s.memberId),
			}));
		const cpus = cpusThatFit(readSetup(lobby()!.room!)!, players.length);
		return [...players, ...Array.from({ length: cpus }, (_, i) => this.cpuSlot(i, rules))];
	}

	private cpuSlot(ordinal: number, rules: MatchRules): Slot {
		const choice = rules.cpuSeats?.[ordinal];
		return { kind: 'cpu', ordinal, level: choice?.level ?? rules.cpuLevel, color: choice?.color, team: choice?.team };
	}

	private changeCpu(ordinal: number, corner: number, change: 'color' | 'level' | 'team'): void {
		const store = this.store();
		const rules = store?.rules();
		if (!store || !this.canEdit() || !rules) return;
		const slot = this.seats()[corner];
		if (slot?.kind !== 'cpu' || slot.ordinal !== ordinal) return;
		if (change === 'team' && rules.teams !== 2) return;
		const cpuSeats = Array.from({ length: this.cpuCount() }, (_, i) => ({
			level: rules.cpuSeats?.[i]?.level ?? rules.cpuLevel,
			color: rules.cpuSeats?.[i]?.color,
			team: rules.cpuSeats?.[i]?.team,
		}));
		const cpu = cpuSeats[ordinal]!;
		if (change === 'color') cpu.color = ((cpu.color ?? corner) + 1) % SEAT_COLORS.length;
		else if (change === 'team') cpu.team = 1 - versusTeam(rules, corner, cpu.team);
		else cpu.level = (cpu.level % CPU_NAMES.length) + 1;
		store.set({ cpuSeats });
		this.requestUpdate();
	}

	private localLabel(c: number): string {
		return localName(c);
	}

	private cpuCount(): number {
		return this.seats().filter((s) => s.kind === 'cpu').length;
	}

	private canAddCpu(): boolean {
		return this.canEdit() && this.cpuCount() < MAX_TANKS - 1 && this.seats().length < MAX_TANKS;
	}

	private addCpu = (): void => {
		const store = this.store();
		if (!store || !this.canEdit()) return;
		if (!this.canAddCpu()) {
			sfx('deny');
			return;
		}
		sfx('select');
		store.set({ cpus: this.cpuCount() + 1 });
		this.changed();
	};

	private removeCpu = (ordinal = this.cpuCount() - 1): void => {
		const store = this.store();
		if (!store || !this.canEdit()) return;
		const cpus = this.cpuCount();
		if (ordinal < 0 || ordinal >= cpus) {
			sfx('deny');
			return;
		}
		sfx('back');
		const rules = store.rules();
		const cpuSeats = rules?.cpuSeats?.filter((_, i) => i !== ordinal);
		store.set({ cpus: cpus - 1, ...(cpuSeats ? { cpuSeats } : {}) });
		this.changed();
	};

	/** Why the match cannot start, or ''. Translated. */
	private problem(): string {
		if (this.coop) return this.roster.joined.length ? '' : t('Nobody has joined yet.');
		const rules = this.rules();
		if (!rules) return '';
		if (this.online() && this.roster.joined.some((c) => !this.ready.has(c)))
			return t('Waiting for players to confirm.');
		if (this.online()) return joinProblem(readSetup(lobby()!.room!)!);
		if (!this.roster.joined.length) return t('Nobody has joined yet.');
		if (this.roster.joined.some((c) => !this.ready.has(c))) return t('Waiting for players to confirm.');
		const problem =
			versusProblem(versusSeats(this.roster.joined, rules.cpus, rules.cpuLevel)) ||
			versusTeamProblem(rules, this.seats().map((slot) => slot.kind === 'empty' ? undefined : slot.team));
		return problem && t(problem);
	}

	private syncTeamMode(): void {
		const teamMode = this.rules()?.teams === 2;
		if (teamMode === this.teamMode) return;
		this.teamMode = teamMode;
		this.pickingTeam.clear();
		if (teamMode) {
			this.ready.clear();
			this.corners.clear();
		}
		this.changed();
	}

	private changed(): void {
		remembered = {
			key: this.rosterKey(),
			joined: [...this.roster.joined],
			colors: new Map(this.colors),
			teams: new Map(this.teams),
		};
		if (this.online()) {
			// The room hears about it, and its answer comes back through `roomChanged`.
			writeMySeats(
				this.roster.joined.map((c) => ({
					c,
					n: profileName(c),
					color: this.colors.get(c),
					ready: this.ready.has(c),
					team: this.teamMode ? this.teams.get(c) : undefined,
				}))
			);
		} else if (this.startAt && this.problem()) this.timeCountdown(false);
		this.requestUpdate();
	}

	/** Start: the couch's countdown at once; online, the host tells every machine it runs. */
	private start = (): void => {
		if (this.left || this.announced || !this.inCharge()) return;
		this.syncTeamMode();
		if (this.pendingCountdownStop || this.problem()) {
			sfx('deny');
			return;
		}
		if (this.startAt || (this.online() && countdownRunning())) {
			if (this.online()) this.go();
			else this.startCouch();
			return;
		}
		sfx('select');
		if (this.online()) setCountdown(true);
		else this.timeCountdown(true);
		this.requestUpdate();
	};

	private timeCountdown(go: boolean): void {
		const next = go ? this.startAt || performance.now() + START_SECONDS * 1000 : 0;
		if (next === this.startAt) return;
		this.startAt = next;
		this.shownSecond = -1;
	}

	private tick(): void {
		if (!this.startAt || this.left) return;
		const ms = this.startAt - performance.now();
		if (ms <= 0) {
			if (this.online()) this.go();
			else this.startCouch();
			return;
		}
		const second = Math.ceil(ms / 1000);
		if (second === this.shownSecond) return;
		this.shownSecond = second;
		sfx('count');
		if (!hiddenNow()) this.requestUpdate();
	}

	private startCouch(): void {
		if (this.problem()) {
			this.timeCountdown(false);
			return;
		}
		this.left = true;
		sfx('go');
		if (this.coop) {
			this.startCoop(this.coop);
			return;
		}
		const r = couchRules.rules()!;
		const seats = versusSeats(this.roster.joined, r.cpus, r.cpuLevel);
		const config = versusConfig(r.mapId, r.timeLimitSec, seats, r.lives, couchRules.level(), scoreRules(r));
		this.seats().forEach((seat, k) => {
			const player = config.players[k];
			if (!player || seat.kind === 'empty') return;
			player.color = seat.color ?? k;
			player.team = versusTeam(r, k, seat.team);
			if (seat.kind === 'cpu') player.cpu = seat.level;
			else player.name = profileName(seat.controllerIndex);
		});
		nav.toGame(config, { kind: 'versus' });
	}

	/** Together: the stage starts, every player on their own controller. */
	private startCoop({ stage, asBoss }: CoopSetup): void {
		const seats = [...this.roster.joined];
		const config = campaignConfig(stage, seats, stageStarts(stage), settings.get().difficulty, asBoss);
		this.roster.joined.forEach((c, k) => {
			if (config.players[k]) config.players[k]!.name = profileName(c);
		});
		nav.toGame(config, { kind: 'campaign' });
	}

	/** Online, the countdown is over: the host says so to the room; everyone else waits to hear it. */
	private go(): void {
		const room = lobby()?.room;
		const setup = room && readSetup(room);
		if (this.announced || this.pendingCountdownStop || !isHostHere() || !setup || this.problem()) return;
		this.announced = true;
		void announceStart().catch(() => (this.announced = false));
	}

	//panels over this screen=======================================================
	// Whoever reaches for a controller drives a panel, not one seat: the screen under it reads one
	// controller per player, and gets that back once the last panel closes.

	private async overlay<T>(open: () => Promise<T>): Promise<T | null> {
		// One press can arrive on a controller's own channel and on the UI's in the same frame.
		if (this.overlaid) return null;
		this.overlaid = true;
		const cw = ControlWrap.getInstance();
		cw.uiInputMode = UIInputMode.single;
		try {
			return await open();
		} finally {
			this.overlaid = false;
			if (this.isConnected && !this.left && !UIMaster.instance.hasPanel) cw.uiInputMode = UIInputMode.multi;
		}
	}

	private openRules = (): void => {
		const store = this.store();
		if (!store || !this.canEdit()) return;
		sfx('select');
		void this.overlay(() => MatchRulesPanel.open(store, this.start)).then(() => {
			this.syncTeamMode();
			this.requestUpdate();
		});
	};

	/** A pad's Start, or Escape: every action this screen has, as a menu a cursor walks. */
	private menu = (controller?: number): void => {
		if (this.left || UIMaster.instance.hasPanel) return;
		sfx('select');
		const choices: Choice[] = [];
		const counting = this.counting();
		if (this.inCharge()) choices.push({ name: 'start', label: counting ? t('Start now') : t('Start') });
		if (counting && this.canStop(controller)) choices.push({ name: 'stop', label: t('Cancel countdown') });
		if (this.canEdit()) {
			choices.push({ name: 'rules', label: t('Match rules') });
			if (this.canAddCpu()) choices.push({ name: 'add-cpu', label: t('Add a CPU') });
			for (const [corner, slot] of this.seats().entries()) {
				if (slot.kind !== 'cpu') continue;
				choices.push({ name: `cpu-${slot.ordinal}`, label: t('Configure CPU {{n}}', { n: corner + 1 }) });
			}
		}
		if (!counting && this.online()) {
			if (isHostHere()) choices.push({ name: 'manage', label: t('Manage room') });
			choices.push({ name: 'players', label: t('Players') });
			if (isHostHere() && !roomFull())
				choices.push({ name: 'invite', label: inviteLabel(), help: INVITE_HELP() });
			choices.push({ name: 'leave', label: this.leaveLabel() });
		} else if (!counting) choices.push({ name: 'back', label: t('Back') });
		if (!choices.length) return;
		void this.overlay(() => ChoicePanel.ask(t('Menu'), choices)).then((choice) => {
			if (choice === 'start') this.start();
			else if (choice === 'stop') this.cancelCountdown(controller);
			else if (choice === 'add-cpu') this.addCpu();
			else if (choice?.startsWith('cpu-')) void this.configureCpu(Number(choice.slice(4)));
			else if (choice === 'rules') this.openRules();
			else if (choice === 'manage') this.openManagement();
			else if (choice === 'players') openRoomPanel();
			else if (choice === 'invite') this.inviteToRoom();
			else if (choice === 'leave') this.back();
			else if (choice === 'back') this.back();
		});
	};

	private openManagement = (): void => {
		if (this.canEdit() && this.online()) void this.overlay(manageRoom);
	};

	private inviteToRoom = (): void => {
		if (this.canEdit() && this.online()) void invite();
	};

	private leaveLabel(): string {
		return isHostHere() ? t('Close the room') : t('Leave the room');
	}

	private async configureCpu(ordinal: number): Promise<void> {
		const corner = this.seats().findIndex((slot) => slot.kind === 'cpu' && slot.ordinal === ordinal);
		if (!this.canEdit() || corner < 0) return;
		const choice = await this.overlay(() =>
			ChoicePanel.ask(t('Configure CPU {{n}}', { n: corner + 1 }), [
				{ name: 'color', label: t('Change color') },
				{ name: 'level', label: t('Change difficulty') },
				...(this.teamMode ? [{ name: 'team', label: t('Change team') }] : []),
				{ name: 'remove', label: t('Remove') },
			])
		);
		if (choice === 'color' || choice === 'level' || choice === 'team') this.changeCpu(ordinal, corner, choice);
		else if (choice === 'remove') this.removeCpu(ordinal);
	}

	//drawing=======================================================================

	/** Global actions show the last active controller's bindings. */
	private glyphIndex(): number {
		const last = hintPlayerIndex();
		return this.controllers().includes(last) ? last : (this.roster.joined[0] ?? this.controllers()[0]!);
	}

	/** No key to press on the glass: touch alone, or the controller is the touch screen. */
	private noKeys(index = this.glyphIndex()): boolean {
		return isTouchOnly() || tapped(index);
	}

	private keyLabel(text: string, index = this.glyphIndex()) {
		return renderKeyText(this.noKeys(index) ? text.replace(/%\w+% ?/g, '') : text, hintGlyphCtx(index));
	}

	private renderSlot(slot: Slot | undefined, k: number) {
		const color = seatCss(slot && slot.kind !== 'empty' ? (slot.color ?? k) : k);
		const edit = this.canEdit();
		const counting = this.counting();
		const cursors = counting ? [] : this.roster.joined.filter((index) => this.cursorCorner(index) === k);
		const frame = (body: unknown, dim = false) =>
			html`<div
				data-corner=${k}
				class="relative flex h-[13rem] w-[15rem] flex-col items-center justify-center gap-2 rounded-xl border-4 bg-black/50 text-center ${cursors.length ? 'ring-2 ring-white ring-offset-2 ring-offset-black' : dim ? 'opacity-65' : ''}"
				style="border-color:${color}"
				@contextmenu=${(e: MouseEvent) => {
					if (slot?.kind !== 'cpu' || !edit || !this.canEdit()) return;
					e.preventDefault();
					e.stopPropagation();
					this.removeCpu(slot.ordinal);
				}}
			>
				${cursors.length && (slot?.kind !== 'player' || cursors.length > 1)
					? html`<div class="absolute left-2 top-1 flex gap-1">
							${cursors.map((index) => html`<span class="rounded bg-white px-1.5 font-bold text-black">${t('P{{n}}', { n: this.ownCorner(index) + 1 })}</span>`)}
						</div>`
					: ''}
				${body}
			</div>`;
		const close = (title: string, act: () => void) =>
			counting ? '' : html`<button
				type="button"
				class="absolute right-1 top-1 flex h-[2.2rem] w-[2.2rem] cursor-pointer items-center justify-center rounded-full text-[1.4rem] font-black text-white/70 hover:bg-white/15"
				title=${title}
				aria-label=${title}
				@click=${(e: Event) => {
					e.stopPropagation();
					act();
				}}
			>
				×
			</button>`;
		if (!slot || slot.kind === 'empty')
			return frame(html`<div class="text-[1.3rem] font-bold text-white/60">${t('Empty')}</div>
				${this.canAddCpu() ? this.renderButton(this.keyLabel(t('%fire% Add a CPU'), cursors[0]), this.addCpu) : ''}`, true);

		const team = this.teamMode
			? t('Team {{n}}', { n: (slot.team ?? k % 2) + 1 })
			: '';
		if (slot.kind === 'cpu')
			return frame(
				html`<div class="text-[3rem] leading-none">${icon('ui-enemy')}</div>
					<div class="text-[1.2rem] font-bold">${t(CPU_NAMES[slot.level - 1] ?? '')}</div>
					${team ? html`<div>${team}</div>` : ''}
					${edit ? html`
						${this.renderButton(this.keyLabel(t('%fire% Configure'), cursors[0]), () => void this.configureCpu(slot.ordinal))}
						${close(t('Remove'), () => this.removeCpu(slot.ordinal))}
					` : ''}`,
				true
			);

		const index = slot.controllerIndex;
		const head = html`<div class="text-[3.2rem] font-black leading-none" style="color:${color}">
				${t('P{{n}}', { n: k + 1 })}
			</div>
			<div class="max-w-[13rem] truncate text-[1.2rem] font-bold text-white/80">${slot.name}</div>`;
		if (slot.away)
			return frame(html`${head}<div class="animate-pulse text-[1.2rem] font-black text-amber-300">${t('Reconnecting…')}</div>`);

		const leave = close(t('Leave'), () => {
			if (this.left || this.counting() || !this.roster.joined.includes(index)) return;
			this.dropSeat(index);
			this.changed();
		});
		if (index === -1 || this.coop || slot.ready || counting)
			return frame(html`${head}
				${team ? html`<div>${team}</div>` : ''}
				${this.coop ? '' : html`<div>${slot.ready ? t('Ready') : t('Choosing…')}</div>`}
				${index !== -1 && !this.coop && !counting && slot.ready
					? this.renderButton(this.keyLabel(t('%swap% Edit'), index), () => this.editSeat(index), 'border-white/25 px-2')
					: ''}
				${index === -1 ? '' : leave}`);

		const choosingTeam = this.pickingTeam.has(index);
		const label = choosingTeam ? team : t('Color');
		const change = (step: number) => choosingTeam ? this.cycleTeam(index) : this.cycleColor(index, step);
		const arrow = (left: boolean) => html`<button
			type="button"
			class="flex size-8 cursor-pointer items-center justify-center rounded border border-white/30 hover:bg-white/15"
			aria-label=${left ? t('Previous choice') : t('Next choice')}
			@click=${() => change(left ? -1 : 1)}
		>
			${this.noKeys(index) ? (left ? '‹' : '›') : this.keyLabel(left ? '%left%' : '%right%', index)}
		</button>`;
		return frame(html`${head}
			<div class="flex items-center gap-2">
				${arrow(true)}
				<span class="flex min-w-20 items-center justify-center gap-2">
					${choosingTeam ? '' : html`<span class="size-4 rounded-full border border-white/50" style="background:${color}"></span>`}
					${label}
				</span>
				${arrow(false)}
			</div>
			${this.renderButton(
				this.keyLabel(!choosingTeam && this.teamMode ? t('%fire% Next') : t('%fire% Confirm'), index),
				() => this.press(index),
				'border-accent px-2'
			)}
			${leave}`);
	}

	private renderButton(
		label: unknown,
		press: () => void,
		cls = 'border-white/25 bg-black/50 hover:bg-white/15',
		name = ''
	) {
		return html`<button
			type="button"
			name=${name}
			class="cursor-pointer rounded-lg border-2 px-5 py-1.5 text-[1.1rem] font-bold ${cls}"
			@click=${press}
		>
			${label}
		</button>`;
	}

	/** The rules in one line, for everyone; a click opens them for whoever may change them. */
	private renderRules() {
		const store = this.store();
		const rules = this.rules();
		if (!store || !rules) return '';
		const parts = [
			mapLabel(store, rules),
			modeLabel(rules.mode),
			timeLabel(rules.timeLimitSec),
			rules.mode === 'score' ? t('{{n}} points', { n: rules.scoreTarget }) : livesLabel(rules.lives),
			t(CPU_NAMES[rules.cpuLevel - 1] ?? ''),
		];
		if (rules.teams === 2) parts.push(t('Two teams'));
		const edit = this.canEdit();
		return html`<div
			class="rounded-lg bg-black/40 px-4 py-1.5 text-[1.15rem] font-bold text-white/85 ${edit ? 'cursor-pointer hover:bg-white/10' : ''}"
			@click=${edit ? this.openRules : () => {}}
		>
			${parts.join(' · ')}
		</div>`;
	}

	private renderButtons(ready: boolean) {
		const charge = this.inCharge();
		const buttons = [];
		if (this.counting()) {
			if (charge)
				buttons.push(this.renderButton(this.keyLabel(t('%gear% Start now')), this.start, undefined, 'start'));
			if (this.canStop()) {
				const last = this.glyphIndex();
				const index =
					this.inCharge() || this.ready.has(last) ? last : (this.roster.joined.find((c) => this.ready.has(c)) ?? last);
				const hint = ControllerId.isGamepad(index) ? t('%cancel% %swap% Cancel countdown') : t('%swap% Cancel countdown');
				buttons.push(this.renderButton(this.keyLabel(hint, index), () => this.cancelCountdown(), undefined, 'stop'));
			}
			return html`<div class="flex flex-wrap items-center justify-center gap-3">${buttons}</div>`;
		}
		if (charge)
			buttons.push(
				this.renderButton(
					this.keyLabel(t('%gear% Start')),
					this.start,
					ready ? 'border-accent bg-accent text-black' : 'border-white/25 bg-black/50 opacity-40',
					'start'
				)
			);
		if (this.canEdit())
			buttons.push(this.renderButton(t('Match rules'), this.openRules, undefined, 'rules'));
		if (this.online()) {
			if (isHostHere())
				buttons.push(
					this.renderButton(t('Manage room'), this.openManagement, undefined, 'manage')
				);
			buttons.push(this.renderButton(roomPanelLabel(this.glyphIndex()), openRoomPanel, undefined, 'players'));
			if (isHostHere() && !roomFull())
				buttons.push(this.renderButton(inviteLabel(), this.inviteToRoom, undefined, 'invite'));
		}
		buttons.push(
			this.renderButton(
				this.online() ? this.leaveLabel() : t('Back'),
				this.back,
				undefined,
				'back'
			)
		);
		return html`<div class="flex flex-wrap items-center justify-center gap-3">${buttons}</div>
			${this.noKeys() ? '' : html`<div class="text-[1rem] text-white/60">
				${this.ready.size && this.canEdit() && !this.coop
					? html`${this.keyLabel(t('%left% %right% Move between slots'))} · `
					: ''}
				${this.keyLabel(t('%escape% Menu'))}
			</div>`}`;
	}

	private renderStatus(problem: string, second: number) {
		if (second > 0)
			return html`<span class="text-accent"
				>${t('Starting in {{n}}', { n: Math.min(START_SECONDS, second) })}</span
			>`;
		const room = this.online() ? lobby()?.room : undefined;
		if (room && roomMatch(room) && !isHostHere())
			return html`<span class="text-amber-300">${t('A match is being played. You are in the next one.')}</span>`;
		if (problem) return html`<span class="text-amber-300">${problem}</span>`;
		if (this.inCharge())
			return html`<span class="text-emerald-300">${this.keyLabel(t('Press %gear% to start.'))}</span>`;
		return html`<span class="text-emerald-300">${t('Waiting for the host to start…')}</span>`;
	}

	/** Online: what only a room has — its private link, and the room list server gone quiet. */
	private renderRoomNotes() {
		const l = lobby();
		if (!this.online() || !l?.room) return '';
		const unlisted = l.listed !== null && l.visibility === 'private' && this.canEdit();
		return html`${l.room.data.announcement ? html`<div class="max-w-[60rem] break-words text-center text-[1.15rem] leading-tight text-amber-200">${t('Announcement')} · ${l.room.data.announcement.slice(0, 120)}</div>` : ''}${
			unlisted
				? html`<div
						class="flex max-w-[48rem] items-center gap-3 rounded-xl border border-white/10 bg-black/40 px-4 py-1.5"
					>
						<span class="shrink-0 text-white/60">${t('Private room')}</span>
						<span
							class="min-w-0 flex-1 cursor-pointer truncate text-center font-mono text-accent select-text"
							@click=${this.inviteToRoom}
							>${roomInvite()}</span
						>
					</div>`
				: ''
		}
		${
			l.listed === false
				? html`<p class="max-w-[48rem] text-center text-[1rem] leading-snug text-amber-300">
						${t('The room list server is not answering, so new players cannot come in. Everyone here plays on.')}
					</p>`
				: ''
		}`;
	}

	render() {
		const seats = this.seats();
		const counting = this.counting();
		const waiting = this.controllers().filter((index) => !this.roster.joined.includes(index));
		const full = this.online() ? seatsLeft() <= 0 : this.roster.joined.length >= MAX_TANKS;
		const problem = this.problem();
		const second = this.startAt ? Math.ceil((this.startAt - performance.now()) / 1000) : 0;
		const room = this.online() ? lobby()?.room : undefined;
		const watching = room ? watchers() : [];
		const title = room ? room.name : this.coop ? t('Who is playing?') : t('Versus');
		return html`<div class="absolute inset-0 flex flex-col items-center justify-center gap-3 pb-6">
			<h2 class="text-[2.2rem] font-black">${title}</h2>
			${this.renderRules()} ${this.renderRoomNotes()}
			<p class="text-[1.15rem] text-white/75">
				${counting ? '' : isMobileDevice() ? t('Tap to join.') : this.keyLabel(t('Press %fire% to join. The first to press is P1, the next is P2.'))}
				${room ? (room.data.noWatch ? t('Spectators are disabled.') : t('A machine nobody joins on watches the match.')) : ''}
			</p>
			<div class="flex gap-4">${[0, 1, 2, 3].map((k) => this.renderSlot(seats[k], k))}</div>
			<div class="flex min-h-[3.4rem] flex-wrap items-center justify-center gap-3">
				${
					full || counting
						? ''
						: waiting.map(
								(index) =>
									html`<button
										type="button"
										class="flex cursor-pointer items-center gap-2 rounded-lg border-2 border-white/25 bg-black/50 px-3 py-1.5 text-[1.1rem] font-bold hover:bg-white/15"
										title=${t('Join')}
										@click=${() => this.press(index)}
									>
										<span>${seatName(index)}</span>
										${
											tapped(index)
												? html`<span>${icon('ui-tap')}</span>`
												: html`<span
														>${renderKeyText('%fire%', glyphCtxForPlayer(index))}</span
													>`
										}
									</button>`
							)
				}
			</div>
			${
				room
					? html`<p class="min-h-[1.5rem] text-[1.05rem] text-white/60">
							${watching.length ? t('Watching: {{who}}', { who: watching.join(' · ') }) : ''}
						</p>`
					: ''
			}
			<div class="h-[2.6rem] text-center text-[1.5rem] font-black">${this.renderStatus(problem, second)}</div>
			${this.renderButtons(!problem)}
		</div>`;
	}
}
register(JoinScreen);
