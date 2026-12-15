// Online, step two: the room. The host chooses the arena and the rules; Start takes every machine
// to the join screen, where each seats as many players as it has people at its controllers
// (`JoinScreen`). The settings live in the room's data, so every machine reads the same ones —
// and the host's machine is the room, so it closes when the host leaves.
import { AlertPanel, register, html } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { icon } from '../icons';
import { nav } from '../app';
import type { LevelDef } from '../game/levels';
import { RECIPES, getRecipe } from '../game/maps';
import { MAX_TANKS, SCORE_HPS, SCORE_TARGETS } from '../game/matchSetup';
import { seatCss } from '../game/palette';
import {
	DELAYS,
	cpusThatFit,
	encodeSetup,
	hostLevel,
	lobby,
	openJoin,
	readPhase,
	readSetup,
	reopenRoom,
	setHostLevel,
	startProblem,
	type RoomSetup,
} from '../net/online';
import { myLevels } from '../store/levels';
import { CPU_NAMES } from './labels';
import { MODES, MODE_HELP, SCORE_HP_HELP, SCORE_TARGET_HELP, modeLabel, percentLabel } from './versusRules';
import { inviteFriend } from './manualConnect';
import { AnimScreen } from './transitions';
import '../components';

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

function livesLabel(n: number): string {
	return n === 1 ? t('1 (no respawn)') : t('{{n}} tanks', { n });
}

export class RoomScreen extends AnimScreen {
	static readonly tag = 'app-room';
	static suspendOnExit = false;

	private offs: (() => void)[] = [];
	private left = false;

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
			l.on('roomDataChanged', changed),
			l.on('roomClosed', ({ reason }) => this.closed(reason === 'kicked'))
		);
		// Back from a match: the room takes players again. A guest arriving while the room says
		// who plays goes straight there.
		if (!this.isHost()) this.checkJoin();
		else void reopenRoom();
	}

	async enterAni(): Promise<void> {
		await super.enterAni();
		const l = lobby();
		// Listed nowhere: an invite is the only way anyone can come.
		if (this.isConnected && this.isHost() && l?.room && !l.caps.listRooms && l.room.members.length < 2)
			inviteFriend();
	}

	disconnectedCallback(): void {
		for (const off of this.offs.splice(0)) off();
		super.disconnectedCallback();
	}

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			this.leave();
			return true;
		}
		return super.captureInput(ip);
	}

	private isHost(): boolean {
		const l = lobby();
		return !!l?.room && l.room.hostId === l.self?.id;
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

	private closed(kicked: boolean): void {
		if (this.left) return;
		this.left = true;
		void AlertPanel.alert(html`${kicked ? t('You were removed from the room.') : t('The host closed the room.')}`)
			.catch(() => {})
			.then(() => nav.toOnline());
	}

	private leave = (): void => {
		if (this.left) return;
		const go = (): void => {
			this.left = true;
			sfx('back');
			void lobby()
				?.leaveRoom()
				.catch(() => {})
				.then(() => nav.toOnline());
		};
		if (!this.isHost() || (lobby()?.room?.members.length ?? 1) < 2) {
			go();
			return;
		}
		AlertPanel.confirm(html`${t('Close the room? Everyone in it is sent back to the list.')}`).then(
			(ok) => {
				if (ok) go();
			},
			() => {}
		);
	};

	private valueOf(name: string): string {
		return (this.querySelector(`app-select[name=${name}]`) as unknown as { value: string }).value;
	}

	/** Host: write one changed setting. The room's data is what everyone, the host included, then reads. */
	private write(patch: Partial<RoomSetup>): void {
		const setup = this.setup();
		if (!setup || !this.isHost()) return;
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

	private onRollback = (): void => this.write({ rollback: this.valueOf('rollback') === t('On') });

	private onUdp = (): void => this.write({ udp: this.valueOf('udp') === t('On') });

	private onDelay = (): void =>
		this.write({ delay: [0, ...DELAYS].find((n) => delayLabel(n) === this.valueOf('delay')) ?? 0 });

	private onCpuLevel = (): void =>
		this.write({ cpuLevel: CPU_NAMES.findIndex((name) => t(name) === this.valueOf('cpu-level')) + 1 || 2 });

	private start = (): void => {
		const room = lobby()?.room;
		const setup = this.setup();
		// A mouse presses a locked button too.
		if (!room || !setup || !this.isHost() || startProblem(setup, room.members.length)) return;
		void openJoin();
	};

	private renderSeats(setup: RoomSetup) {
		const l = lobby()!;
		const members = l.room!.members.slice(0, MAX_TANKS);
		// Each machine brings one player at least; how many more it brings is said on the join screen.
		const cpus = cpusThatFit(setup, members.length);
		const slot = (k: number, body: unknown, dim = false) =>
			html`<div
				class="flex h-[9rem] w-[13rem] flex-col items-center justify-center gap-1 rounded-xl border-4 bg-black/50 text-center ${dim ? 'opacity-45' : ''}"
				style="border-color:${seatCss(k)}"
			>
				${body}
			</div>`;
		return html`<div class="grid grid-cols-2 gap-4">
			${[0, 1, 2, 3].map((k) => {
				const m = members[k];
				if (m)
					return slot(
						k,
						html`<div class="max-w-[11rem] truncate text-[1.5rem] font-black" style="color:${seatCss(k)}">
								${m.isHost ? html`${icon('i-crown')} ` : ''}${m.name}
							</div>
							${m.id === l.self?.id ? html`<div class="text-[0.9rem] text-white/60">${t('You')}</div>` : ''}`
					);
				if (k < members.length + cpus)
					return slot(
						k,
						html`<div class="text-[2.4rem] leading-none">${icon('ui-enemy')}</div>
							<div class="text-[1.1rem] font-bold">${t(CPU_NAMES[setup.cpuLevel - 1] ?? '')}</div>`,
						true
					);
				return slot(k, html`<div class="text-[1.2rem] font-bold text-white/60">${t('Empty')}</div>`, true);
			})}
		</div>`;
	}

	private renderHostControls(setup: RoomSetup, problem: string) {
		const levels = myLevels();
		const level = hostLevel();
		const maps = [...RECIPES.map((m) => t(m.name)), ...levels.map(levelLabel)];
		const chosen =
			level && levels.includes(level) ? levelLabel(level, levels.indexOf(level)) : t(getRecipe(setup.mapId).name);
		return html`<app-list class="block w-[34rem] text-[1.1rem]">
			<div class="flex h-[min(33rem,calc(100vh-13.5rem))] flex-col">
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
						options=${[t('On'), t('Off')].join(',')}
						value=${onOff(setup.rollback)}
						help=${t2('On: a tank moves at once and is corrected if the other machine pressed something else. Off: every machine waits for every press.')}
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
						options=${[0, ...DELAYS].map(delayLabel).join(',')}
						value=${delayLabel(setup.delay)}
						help=${t2('Frames between a press and the tank moving. Auto measures the connection and keeps adjusting.')}
						@callback=${this.onDelay}
						>${t('Input delay')}</app-select
					>
				</app-scroll>
			</div>
			<app-hori class="block" stretch>
				<app-btn
					name="start"
					?lock=${!!problem}
					lockhelp=${problem}
					help=${t2('Everyone says who plays on their machine, then the match begins.')}
					@callback=${this.start}
					>${t('Start')}</app-btn
				>
				<app-btn
					name="invite"
					?lock=${lobby()!.room!.members.length >= MAX_TANKS}
					lockhelp=${t2('The room is full.')}
					help=${t2('A link, QR code or text to send to a friend. It works even when the room list server is down.')}
					@callback=${inviteFriend}
					>${t('Invite a friend')}</app-btn
				>
				<app-btn name="leave" help=${t2('Your machine is the room: leaving closes it.')} @callback=${this.leave}
					>${t('Close the room')}</app-btn
				>
			</app-hori>
		</app-list>`;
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
				<div class="flex justify-between"><span>${t('Rollback')}</span><b>${onOff(setup.rollback)}</b></div>
				<div class="flex justify-between"><span>${t('UDP')}</span><b>${onOff(setup.udp)}</b></div>
				<div class="flex justify-between">
					<span>${t('Input delay')}</span><b>${delayLabel(setup.delay)}</b>
				</div>
			</div>
			<p class="animate-pulse text-[1.3rem] font-bold text-white/70">${t('Waiting for the host to start…')}</p>
			<app-list class="block w-[20rem] text-[1.3rem]">
				<app-btn name="leave" @callback=${this.leave}>${t('Leave the room')}</app-btn>
			</app-list>
		</div>`;
	}

	render() {
		const room = lobby()?.room;
		const setup = this.setup();
		if (!room || !setup) return html``;
		const host = this.isHost();
		const problem = startProblem(setup, room.members.length);
		return html`<div class="absolute inset-0 flex flex-col items-center justify-center gap-4 pb-24">
			<h2 class="text-[2.2rem] font-black">${room.name}</h2>
			<div class="flex items-center gap-10">
				${host ? this.renderHostControls(setup, problem) : this.renderGuestView(setup)}
				${this.renderSeats(setup)}
			</div>
		</div>`;
	}
}
register(RoomScreen);
