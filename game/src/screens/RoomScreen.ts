// Online, step two: the room. The host chooses the arena and the rules; Start takes every machine
// to the join screen, where each seats as many players as it has people at its controllers
// (`JoinScreen`). The settings live in the room's data, so every machine reads the same ones. Here
// is also where a machine waits that came, or quit, while the others play.
import { AlertPanel, register, html } from 'domgameui';
import type { LeaveReason } from '@domgame-netkit/netlobby';
import { NO, type Input } from 'controlwrap';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { icon } from '../icons';
import { nav } from '../app';
import type { LevelDef } from '../game/levels';
import { RECIPES, getRecipe } from '../game/maps';
import { MAX_TANKS, SCORE_HPS, SCORE_TARGETS } from '../game/matchSetup';
import {
	AUTO_ROLLBACK,
	FRAME_CHOICES,
	NET_DEFAULTS,
	WAITS,
	encodeSetup,
	endMatch,
	hostLevel,
	isAway,
	isHostHere,
	lobby,
	openJoin,
	readPhase,
	readSetup,
	roomMatch,
	setHostLevel,
	setWhereabouts,
	whereabouts,
	type RoomSetup,
} from '../net/online';
import { askToLeaveRoom, openRoomPanel } from '../net/roomPanel';
import { myLevels } from '../store/levels';
import { CPU_NAMES, roomOverText } from './labels';
import { roomPanelLabel } from './roomPanelLabel';
import { MODES, MODE_HELP, SCORE_HP_HELP, SCORE_TARGET_HELP, modeLabel, percentLabel } from './versusRules';
import { inviteFriend } from './manualConnect';
import { copyInviteLabel, copyRoomInvite, roomInvite } from './roomLink';
import { AnimScreen } from './transitions';
import '../components';

/** How long the copy button says that it did. */
const COPIED_MS = 2000;

const TIME_LIMITS = [0, 120, 180, 300];
const LIVES = [1, 2, 3];
const CPU_COUNTS = Array.from({ length: MAX_TANKS }, (_, n) => n);

/** A drawn level in the map list. Numbered: two levels may share a name, and a selector's values must differ. */
function levelLabel(level: LevelDef, k: number): string {
	return `#${k + 1} ${level.name.replaceAll(',', ' ')}`;
}

function timeLabel(sec: number): string {
	return sec === 0 ? t('No limit') : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

function onOff(on: boolean): string {
	return on ? t('On') : t('Off');
}

function delayLabel(frames: number): string {
	return frames === 0 ? t('Auto') : t('{{n}} frames', { n: frames });
}

const ROLLBACKS = [AUTO_ROLLBACK, 0, ...FRAME_CHOICES];

function rollbackLabel(frames: number): string {
	if (frames === AUTO_ROLLBACK) return t('Auto');
	return frames === 0 ? t('Off') : t('{{n}} frames', { n: frames });
}

function waitLabel(sec: number): string {
	return t('{{n}} seconds', { n: sec });
}

function livesLabel(n: number): string {
	return n === 1 ? t('1 (no respawn)') : t('{{n}} tanks', { n });
}

export class RoomScreen extends AnimScreen {
	static readonly tag = 'app-room';
	static suspendOnExit = false;

	private offs: (() => void)[] = [];
	private left = false;
	private copied = 0;

	connectedCallback(): void {
		super.connectedCallback();
		const l = lobby();
		if (!l?.room) {
			nav.toOnline();
			return;
		}
		const changed = (): void => {
			this.requestUpdate();
			this.checkJoin();
		};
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
		setWhereabouts('room');
		// The host back in the room is the match being over. A guest arriving while the room says
		// who plays goes straight there.
		if (isHostHere()) void endMatch().catch(() => {});
		else this.checkJoin();
	}

	async enterAni(): Promise<void> {
		await super.enterAni();
		const l = lobby();
		// Listed nowhere: an invite is the only way anyone can come.
		if (this.isConnected && isHostHere() && l?.room && !l.caps.listRooms && l.room.members.length < 2)
			inviteFriend();
	}

	disconnectedCallback(): void {
		for (const off of this.offs.splice(0)) off();
		clearTimeout(this.copied);
		super.disconnectedCallback();
	}

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			askToLeaveRoom();
			return true;
		}
		return super.captureInput(ip);
	}

	private setup(): RoomSetup | null {
		const room = lobby()?.room;
		return room ? readSetup(room) : null;
	}

	/** The host has said Start: every machine goes to say who plays on it. */
	private checkJoin(): void {
		const room = lobby()?.room;
		if (this.left || !room || readPhase(room) !== 'join') return;
		this.left = true;
		sfx('go');
		nav.toRoomJoin();
	}

	private closed(reason: LeaveReason): void {
		if (this.left) return;
		this.left = true;
		void AlertPanel.alert(html`${roomOverText(reason)}`)
			.catch(() => {})
			.then(() => nav.toOnline());
	}

	/** The room is this machine's now. A level the last host drew is not on it. */
	private takeOver(): void {
		const setup = this.setup();
		if (!isHostHere() || !setup?.levelName || hostLevel()) return;
		this.write({ levelName: '' });
	}

	private valueOf(name: string): string {
		return (this.querySelector(`app-select[name=${name}]`) as unknown as { value: string }).value;
	}

	/** Host: write one changed setting. The room's data is what everyone, the host included, then reads. */
	private write(patch: Partial<RoomSetup>): void {
		const setup = this.setup();
		if (!setup || !isHostHere()) return;
		void lobby()
			?.setRoomData(encodeSetup({ ...setup, ...patch }))
			.catch(() => {});
	}

	private onMap = (): void => {
		const name = this.valueOf('map');
		const levels = myLevels();
		const level = levels.find((l, k) => levelLabel(l, k) === name);
		setHostLevel(level);
		if (level) this.write({ levelName: level.name });
		else this.write({ levelName: '', mapId: RECIPES.find((m) => t(m.name) === name)?.id ?? RECIPES[0]!.id });
	};

	private onTime = (): void =>
		this.write({ timeLimitSec: TIME_LIMITS.find((sec) => timeLabel(sec) === this.valueOf('time')) ?? 0 });

	private onMode = (): void =>
		this.write({ mode: MODES.find((mode) => modeLabel(mode) === this.valueOf('mode')) ?? 'last' });

	private onScoreTarget = (): void => this.write({ scoreTarget: Number(this.valueOf('score-target')) || 10 });

	private onScoreHp = (): void =>
		this.write({ scoreHp: SCORE_HPS.find((n) => percentLabel(n) === this.valueOf('score-hp')) ?? 50 });

	private onLives = (): void =>
		this.write({ lives: LIVES.find((n) => livesLabel(n) === this.valueOf('lives')) ?? 1 });

	private onCpus = (): void => this.write({ cpus: Number(this.valueOf('cpus')) || 0 });

	private onRollback = (): void =>
		this.write({ rollback: ROLLBACKS.find((n) => rollbackLabel(n) === this.valueOf('rollback')) ?? AUTO_ROLLBACK });

	private onUdp = (): void => this.write({ udp: this.valueOf('udp') === t('On') });

	private onDelay = (): void =>
		this.write({ delay: [0, ...FRAME_CHOICES].find((n) => delayLabel(n) === this.valueOf('delay')) ?? 0 });

	private onWait = (): void =>
		this.write({ wait: WAITS.find((n) => waitLabel(n) === this.valueOf('wait')) ?? NET_DEFAULTS.wait });

	private onCpuLevel = (): void =>
		this.write({ cpuLevel: CPU_NAMES.findIndex((name) => t(name) === this.valueOf('cpu-level')) + 1 || 2 });

	private copyInvite = async (): Promise<void> => {
		if (!(await copyRoomInvite()) || !this.isConnected) return;
		sfx('click');
		clearTimeout(this.copied);
		this.copied = window.setTimeout(() => {
			this.copied = 0;
			this.requestUpdate();
		}, COPIED_MS);
		this.requestUpdate();
	};

	private start = (): void => {
		if (isHostHere()) void openJoin().catch(() => {});
	};

	/** Everyone in the room, and who of them is in the match the others are waiting for. */
	private renderMembers() {
		const { self, room } = lobby()!;
		const match = roomMatch(room);
		return html`<div class="w-[24rem] rounded-xl border border-white/10 bg-black/40 px-5 py-4">
			<div class="flex justify-between text-[1.1rem] font-bold text-white/60">
				<span>${t('In the room')}</span><span>${room!.members.length}/${room!.maxMembers}</span>
			</div>
			${room!.members.map((m) => {
				const playing = match?.machines.includes(m.id) && whereabouts(m) === 'match';
				const lost = isAway(m.id);
				return html`<div class="mt-2 flex items-center gap-2 text-[1.3rem] font-bold">
					<span class="w-[1.6rem]">${m.isHost ? icon('i-crown') : ''}</span>
					<span class="min-w-0 truncate ${lost ? 'opacity-45' : ''}">${m.name}</span>
					${m.id === self?.id ? html`<span class="text-[0.9rem] text-white/60">${t('You')}</span>` : ''}
					${lost ? html`<span class="ml-auto shrink-0 animate-pulse text-[0.95rem] text-amber-300">${t('Reconnecting…')}</span>` : playing ? html`<span class="ml-auto text-[0.95rem] text-amber-300">${t('In the match')}</span>` : ''}
				</div>`;
			})}
			${
				lobby()!.listed === false
					? html`<p class="mt-4 text-[1rem] leading-snug text-amber-300">
							${t('The room list server is not answering, so new players cannot come in. Everyone here plays on.')}
						</p>`
					: ''
			}
		</div>`;
	}

	private renderHostControls(setup: RoomSetup) {
		const levels = myLevels();
		const level = hostLevel();
		const unlisted = lobby()!.listed !== null && lobby()!.visibility === 'private';
		const maps = [...RECIPES.map((m) => t(m.name)), ...levels.map(levelLabel)];
		const chosen =
			level && levels.includes(level) ? levelLabel(level, levels.indexOf(level)) : t(getRecipe(setup.mapId).name);
		return html`<app-list class="block w-[42rem] text-[1.1rem]">
			<div
				class="flex ${unlisted ? 'h-[min(33rem,calc(100cqh-14.5rem))]' : 'h-[min(33rem,calc(100cqh-11rem))]'} flex-col"
			>
				<app-scroll name="rules" .loopCursor=${false}>
					<app-select
						dense
						name="map"
						options=${maps.join(',')}
						value=${chosen}
						help=${t2('The arena. A generated one is new every match; a numbered one is a level you drew.')}
						@callback=${this.onMap}
						>${t('Map')}</app-select
					>
					<app-select
						name="mode"
						options=${MODES.map(modeLabel).join(',')}
						value=${modeLabel(setup.mode)}
						help=${MODE_HELP}
						@callback=${this.onMode}
						>${t('Mode')}</app-select
					>
					<app-select
						name="time"
						options=${TIME_LIMITS.map(timeLabel).join(',')}
						value=${timeLabel(setup.timeLimitSec)}
						help=${t2('Last tank standing: over the last 30 seconds the arena collapses ring by ring. Score match: when time runs out, the most points win.')}
						@callback=${this.onTime}
						>${t('Time limit')}</app-select
					>
					${
						setup.mode === 'score'
							? html`<app-select
										name="score-target"
										options=${SCORE_TARGETS.join(',')}
										value=${String(setup.scoreTarget)}
										help=${SCORE_TARGET_HELP}
										@callback=${this.onScoreTarget}
										>${t('Points to win')}</app-select
									>
									<app-select
										name="score-hp"
										options=${SCORE_HPS.map(percentLabel).join(',')}
										value=${percentLabel(setup.scoreHp)}
										help=${SCORE_HP_HELP}
										@callback=${this.onScoreHp}
										>${t('HP and armour')}</app-select
									>`
							: html`<app-select
									name="lives"
									options=${LIVES.map(livesLabel).join(',')}
									value=${livesLabel(setup.lives)}
									help=${t2('Tanks per player. A destroyed tank comes back at its corner — but every extra life means less HP.')}
									@callback=${this.onLives}
									>${t('Lives')}</app-select
								>`
					}
					<app-select
						name="cpus"
						options=${CPU_COUNTS.join(',')}
						value=${String(setup.cpus)}
						help=${t2('CPU tanks take the corners the players leave free.')}
						@callback=${this.onCpus}
						>${t('CPU tanks')}</app-select
					>
					<app-select
						name="cpu-level"
						options=${CPU_NAMES.map((name) => t(name)).join(',')}
						value=${t(CPU_NAMES[setup.cpuLevel - 1] ?? CPU_NAMES[1]!)}
						@callback=${this.onCpuLevel}
						>${t('CPU level')}</app-select
					>
					<app-select
						name="rollback"
						options=${ROLLBACKS.map(rollbackLabel).join(',')}
						value=${rollbackLabel(setup.rollback)}
						help=${t2('A tank moves at once and is corrected if the other machine pressed something else, up to this many frames back. Off: every machine waits for every press.')}
						@callback=${this.onRollback}
						>${t('Rollback')}</app-select
					>
					<app-select
						name="udp"
						options=${[t('On'), t('Off')].join(',')}
						value=${onOff(setup.udp)}
						help=${t2('On: presses also travel the fast way, which may lose some. They always travel the sure way too.')}
						@callback=${this.onUdp}
						>${t('UDP')}</app-select
					>
					<app-select
						name="delay"
						options=${[0, ...FRAME_CHOICES].map(delayLabel).join(',')}
						value=${delayLabel(setup.delay)}
						help=${t2('Frames between a press and the tank moving. Auto measures the connection and keeps adjusting.')}
						@callback=${this.onDelay}
						>${t('Input delay')}</app-select
					>
					<app-select
						name="wait"
						options=${WAITS.map(waitLabel).join(',')}
						value=${waitLabel(setup.wait)}
						help=${t2('When a player drops off the network, the match stops this long for them to get back. After that it goes on without them.')}
						@callback=${this.onWait}
						>${t('Wait for a lost player')}</app-select
					>
				</app-scroll>
			</div>
			<app-hori class="block" stretch>
				<app-btn
					name="start"
					help=${t2('Everyone says who plays on their machine, then the match begins.')}
					@callback=${this.start}
					>${t('Start')}</app-btn
				>
				${this.renderInvite()}
				<app-btn
					name="players"
					help=${t2('Who is here and how far away, voice chat, and removing somebody.')}
					@callback=${openRoomPanel}
					>${roomPanelLabel()}</app-btn
				>
				<app-btn
					name="leave"
					help=${t2('Hand the room to somebody else, or close it.')}
					@callback=${askToLeaveRoom}
					>${t('Leave')}</app-btn
				>
			</app-hori>
			${
				unlisted
					? html`<div
							class="mt-2 flex items-center gap-3 rounded-xl border border-white/10 bg-black/40 px-4 py-2"
						>
							<span class="shrink-0 text-white/60">${t('Private room')}</span>
							<span
								class="min-w-0 flex-1 cursor-pointer truncate text-center font-mono text-accent select-text"
								@click=${() => void this.copyInvite()}
								>${roomInvite()}</span
							>
						</div>`
					: ''
			}
		</app-list>`;
	}

	/** A room on the server is shared by a link or a code, good for everybody; any other by one invite a friend. */
	private renderInvite() {
		const l = lobby()!;
		if (l.listed === null)
			return html`<app-btn
				name="invite"
				?lock=${l.room!.members.length >= l.room!.maxMembers}
				lockhelp=${t2('The room is full.')}
				help=${t2('A link, QR code or text for one friend, who sends you a reply to paste here.')}
				@callback=${inviteFriend}
				>${t('Invite a friend')}</app-btn
			>`;
		return html`<app-btn
			name="invite"
			help=${t2('Send it to as many friends as you like. It brings them straight into this room.')}
			@callback=${() => void this.copyInvite()}
			>${this.copied ? t('Copied') : copyInviteLabel()}</app-btn
		>`;
	}

	private renderGuestView(setup: RoomSetup) {
		const map = setup.levelName || t(getRecipe(setup.mapId).name);
		return html`<div class="flex w-[26rem] flex-col items-center gap-3">
			<div class="w-full rounded-lg bg-black/40 px-5 py-3 text-[1.2rem] leading-relaxed text-white/85">
				<div class="flex justify-between"><span>${t('Map')}</span><b>${map}</b></div>
				<div class="flex justify-between">
					<span>${t('Time limit')}</span><b>${timeLabel(setup.timeLimitSec)}</b>
				</div>
				<div class="flex justify-between"><span>${t('Mode')}</span><b>${modeLabel(setup.mode)}</b></div>
				${
					setup.mode === 'score'
						? html`<div class="flex justify-between">
									<span>${t('Points to win')}</span><b>${setup.scoreTarget}</b>
								</div>
								<div class="flex justify-between">
									<span>${t('HP and armour')}</span><b>${percentLabel(setup.scoreHp)}</b>
								</div>`
						: html`<div class="flex justify-between">
								<span>${t('Lives')}</span><b>${livesLabel(setup.lives)}</b>
							</div>`
				}
				<div class="flex justify-between">
					<span>${t('Rollback')}</span><b>${rollbackLabel(setup.rollback)}</b>
				</div>
				<div class="flex justify-between"><span>${t('UDP')}</span><b>${onOff(setup.udp)}</b></div>
				<div class="flex justify-between">
					<span>${t('Input delay')}</span><b>${delayLabel(setup.delay)}</b>
				</div>
				<div class="flex justify-between">
					<span>${t('Wait for a lost player')}</span><b>${waitLabel(setup.wait)}</b>
				</div>
			</div>
			<p class="animate-pulse text-center text-[1.3rem] font-bold text-white/70">
				${
					roomMatch(lobby()?.room)
						? t('A match is being played. You are in the next one.')
						: t('Waiting for the host to start…')
				}
			</p>
			<app-list class="block w-[20rem] text-[1.3rem]">
				<app-btn
					name="players"
					help=${t2('Who is here and how far away, and voice chat.')}
					@callback=${openRoomPanel}
					>${roomPanelLabel()}</app-btn
				>
				<app-btn name="leave" @callback=${askToLeaveRoom}>${t('Leave the room')}</app-btn>
			</app-list>
		</div>`;
	}

	render() {
		const room = lobby()?.room;
		const setup = this.setup();
		if (!room || !setup) return html``;
		return html`<div
			class="absolute inset-0 flex flex-col items-center justify-center gap-4 pb-24 [container-type:size]"
		>
			<h2 class="text-[2.2rem] font-black">${room.name}</h2>
			<div class="flex items-center gap-10">
				${isHostHere() ? this.renderHostControls(setup) : this.renderGuestView(setup)} ${this.renderMembers()}
			</div>
		</div>`;
	}
}
register(RoomScreen);
