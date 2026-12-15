// Online, step one: what this player can do on the left, the rooms other players have opened on the right.
//
// Nothing here is a connection to another player yet — the list comes from the signalling server.
// Joining a room is what opens the link to its host.
import { AlertPanel, register, html, repeat } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import type { RoomBrief } from '@domgame-netkit/netlobby';
import { sfx } from '../audio/sfx';
import { HelpHintBar } from '../components/HelpHintBar';
import { TextPrompt } from '../components/TextPrompt';
import { t, t2 } from '../i18n';
import { icon } from '../icons';
import { nav } from '../app';
import { getRecipe } from '../game/maps';
import { MAX_TANKS } from '../game/matchSetup';
import {
	connect,
	connectManually,
	disconnect,
	encodeSetup,
	MAX_MACHINES,
	NET_DEFAULTS,
	lobby,
	playerName,
	readSetup,
	roomMatch,
	setHostLevel,
	signalServer,
} from '../net/online';
import { settings } from '../store/settings';
import { CreateRoomPanel, defaultRoomName, type NewRoom } from './CreateRoomPanel';
import { explainFailure, forgetLink, joinByInvite, openConnectionDetails, openManualConnection } from './manualConnect';
import { enterRoom, joinByCode } from './roomLink';
import { AnimScreen } from './transitions';
import '../components';

/** How often the list is read again. */
const REFRESH_MS = 4000;

export class OnlineScreen extends AnimScreen {
	static readonly tag = 'app-online';
	static suspendOnExit = false;

	/** The invite this page was opened with: answered instead of reading the list. */
	invite = '';
	/** The room this page's link leads to: entered as soon as the server is reached. */
	room = '';

	private status: 'connecting' | 'ready' | 'failed' = 'connecting';
	private failure = '';
	private rooms: RoomBrief[] = [];
	/** True while a room is being opened or joined: one thing at a time. */
	private busy = false;
	private timer = 0;
	private gone = false;
	private opening: Promise<void> = Promise.resolve();

	connectedCallback(): void {
		super.connectedCallback();
		if (this.invite) return;
		if (lobby()?.caps.listRooms && !lobby()!.room) {
			this.status = 'ready';
			this.listen();
		} else this.opening = this.open();
	}

	async enterAni(): Promise<void> {
		await super.enterAni();
		if (this.gone) return;
		if (this.invite) this.join(this.invite);
		else if (this.room) void this.followLink();
	}

	disconnectedCallback(): void {
		this.gone = true;
		clearInterval(this.timer);
		super.disconnectedCallback();
	}

	/** The selected button may have just been unlocked: its help line says so too. */
	protected updated(): void {
		super.updated();
		document.querySelector<HelpHintBar>(HelpHintBar.tag)?.refresh();
	}

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			this.back();
			return true;
		}
		return super.captureInput(ip);
	}

	private async followLink(): Promise<void> {
		await this.opening;
		if (this.gone || this.status !== 'ready') return;
		const id = this.room;
		this.room = '';
		forgetLink();
		await this.enter(id);
	}

	private back = (): void => {
		disconnect();
		nav.toMenu();
	};

	private async open(): Promise<void> {
		this.status = 'connecting';
		this.requestUpdate();
		try {
			if (!(await connect())) return;
		} catch (err) {
			if (this.gone) return;
			this.status = 'failed';
			this.failure = err instanceof Error ? err.message : String(err);
			this.requestUpdate();
			return;
		}
		if (this.gone) return;
		this.status = 'ready';
		this.listen();
		this.requestUpdate();
	}

	private listen(): void {
		clearInterval(this.timer);
		this.timer = window.setInterval(() => void this.refresh(), REFRESH_MS);
		void this.refresh();
	}

	private refresh = async (): Promise<void> => {
		const l = lobby();
		if (!l?.caps.listRooms || this.busy) return;
		try {
			this.rooms = await l.listRooms();
			this.failure = '';
		} catch (err) {
			this.failure = err instanceof Error ? err.message : String(err);
		}
		if (!this.gone) this.requestUpdate();
	};

	private rename = (): void => {
		void TextPrompt.ask({ heading: t('Your name'), value: playerName(), maxLength: 16 }).then((name) => {
			if (!name || name === playerName()) return;
			settings.set({ online: { name } });
			// The name is part of the connection, so it takes a new one.
			void this.open();
		});
	};

	private details = (): void => {
		const before = signalServer();
		openConnectionDetails(() => {
			if (signalServer() !== before || this.status === 'failed') void this.open();
		});
	};

	private manual = (): void =>
		openManualConnection({ host: () => void this.hostManually(), join: () => this.join() });

	/** A room listed nowhere: the room screen then offers the invite that leads to it. */
	private async hostManually(): Promise<void> {
		if (this.busy || !(await connectManually())) return;
		await this.openRoom({ name: defaultRoomName(), visibility: 'private', password: '' });
	}

	private join(invite = ''): void {
		joinByInvite(invite, () => {
			this.invite = '';
			if (!this.gone) void this.open();
		});
	}

	private create = async (): Promise<void> => {
		if (this.busy || !lobby()) return;
		const room = await CreateRoomPanel.ask();
		if (room && !this.gone) await this.openRoom(room);
	};

	private async openRoom(room: NewRoom): Promise<void> {
		const l = lobby();
		if (!l || this.busy) return;
		this.busy = true;
		const v = settings.get().versus;
		setHostLevel(undefined);
		try {
			await l.createRoom({
				...room,
				maxMembers: MAX_MACHINES,
				data: encodeSetup({
					mapId: getRecipe(v.mapId).id,
					levelName: '',
					timeLimitSec: v.timeLimitSec,
					lives: v.lives,
					mode: v.mode,
					scoreTarget: v.scoreTarget,
					scoreHp: v.scoreHp,
					cpus: Math.min(v.cpus, MAX_TANKS - 1),
					cpuLevel: v.cpuLevel,
					...NET_DEFAULTS,
				}),
			});
			sfx('click');
			nav.toRoom();
		} catch (err) {
			this.busy = false;
			this.requestUpdate();
			void AlertPanel.alert(html`${t('Could not open a room: {{why}}', { why: (err as Error).message })}`);
		}
	}

	private enter = async (id: string, locked = false): Promise<void> => {
		const l = lobby();
		if (!l || this.busy) return;
		this.busy = true;
		this.requestUpdate();
		try {
			await enterRoom(l, id, locked);
			sfx('click');
			nav.toRoom();
		} catch (err) {
			this.busy = false;
			explainFailure(err);
			void this.refresh();
		}
	};

	private roomLine(room: RoomBrief) {
		const setup = readSetup(room);
		const map = setup ? setup.levelName || t(getRecipe(setup.mapId).name) : '';
		const state = roomMatch(room) ? ` · ${t('Playing')}` : '';
		const line = `${room.name} · ${map} · ${room.memberCount}/${room.maxMembers}${state}`;
		return room.locked ? html`${icon('ui-lock')} ${line}` : line;
	}

	private statusLine() {
		if (this.busy) return t('Connecting to the room…');
		if (this.status === 'connecting') return t('Connecting…');
		if (this.status === 'failed')
			return html`<span class="text-amber-300"
				>${t(this.failure)} ${t('Manual connection works without it.')}</span
			>`;
		if (this.failure) return html`<span class="text-amber-300">${t(this.failure)}</span>`;
		return t('Playing as {{name}}', { name: playerName() });
	}

	private renderActions(ready: boolean) {
		return html`<app-list class="block self-start text-[1.3rem]">
			<app-btn
				name="create"
				?lock=${!ready || this.busy}
				lockhelp=${t2('Not connected yet.')}
				help=${t2('Open a room of your own, for everyone or only for friends. Your machine is the room, until you hand it to somebody else.')}
				@callback=${() => void this.create()}
				>${t('Open a room')}</app-btn
			>
			<app-btn
				name="code"
				?lock=${!ready || this.busy}
				lockhelp=${t2('Not connected yet.')}
				help=${t2('Into a friend’s room, by the room code or the link they sent you.')}
				@callback=${() => this.status === 'ready' && !this.busy && joinByCode()}
				>${t('Join by room code')}</app-btn
			>
			<app-btn
				name="name"
				?lock=${this.busy}
				help=${t2('The name other players see. Needs a keyboard.')}
				@callback=${this.rename}
				>${t('Change name')}</app-btn
			>
			<app-btn
				name="details"
				?lock=${this.busy}
				help=${t2('The server that lists rooms, and a TURN server for networks that block direct connections.')}
				@callback=${this.details}
				>${t('Connection details')}</app-btn
			>
			<app-btn
				name="manual"
				?lock=${this.busy}
				help=${t2('Play without the room list server: send a friend a link or a code yourself.')}
				@callback=${this.manual}
				>${t('Manual connection')}</app-btn
			>
			<app-btn name="back" @callback=${this.back}>${t('Back')}</app-btn>
		</app-list>`;
	}

	private renderRooms(ready: boolean) {
		const box = 'flex h-[30rem] min-w-0 flex-col rounded-xl border border-white/10 bg-black/40';
		if (this.status === 'failed')
			return html`<div class="${box} items-center justify-center">
				<app-btn name="retry" class="text-[1.3rem]" @callback=${() => void this.open()}
					>${t('Try again')}</app-btn
				>
			</div>`;
		if (!ready || this.rooms.length === 0)
			return html`<div class="${box} items-center justify-center px-6 text-center text-[1.2rem] text-white/60">
				${ready ? t('No rooms are open. Open one and tell a friend.') : t('Connecting…')}
			</div>`;
		return html`<div class=${box}>
			<app-scroll name="rooms" class="text-[1.2rem]">
				${repeat(
					this.rooms,
					(room) => room.id,
					(room) =>
						html`<app-btn
							name=${`room-${room.id}`}
							?lock=${!room.joinable || this.busy}
							lockhelp=${t2('This room is full.')}
							help=${roomMatch(room) ? t2('They are playing: you wait in the room for the next match.') : t2('Join this room.')}
							@callback=${() => room.joinable && void this.enter(room.id, room.locked)}
							>${this.roomLine(room)}</app-btn
						>`
				)}
			</app-scroll>
		</div>`;
	}

	render() {
		const ready = this.status === 'ready';
		return html`<div class="absolute inset-0 flex flex-col items-center justify-center gap-4 pb-20">
			<h2 class="text-[2.4rem] font-black">${t('Online')}</h2>
			<p class="min-h-[1.6rem] text-[1.1rem] text-white/75">${this.statusLine()}</p>
			<app-hori class="block w-[64rem] max-w-[94%]" .loopCursor=${false} .template=${'20rem minmax(0,1fr)'}>
				${this.renderActions(ready)} ${this.renderRooms(ready)}
			</app-hori>
		</div>`;
	}
}
register(OnlineScreen);
