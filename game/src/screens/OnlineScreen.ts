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
	canPlayOnline,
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

	private status: 'connecting' | 'ready' | 'failed' | 'unsupported' = 'connecting';
	private failure = '';
	private listFailed = false;
	private rooms: RoomBrief[] | null = null;
	/** True while a room is being opened or joined: one thing at a time. */
	private busy = false;
	private timer = 0;
	private gone = false;

	connectedCallback(): void {
		super.connectedCallback();
		const current = lobby();
		if (!this.invite && current?.caps.listRooms && !current.room) {
			this.status = 'ready';
		} else if (!canPlayOnline()) this.status = 'unsupported';
	}

	async enterAni(): Promise<void> {
		await super.enterAni();
		if (this.gone) return;
		if (this.status === 'unsupported') {
			if (this.room || this.invite) forgetLink();
			void AlertPanel.alert(
				html`${t('Online play needs WebRTC, but this browser could not start it. Select OK to return to the main menu.')}`
			).then(() => {
				if (!this.gone) this.back();
			});
		} else if (this.invite) this.join(this.invite);
		else if (this.status === 'ready') this.ready();
		else void this.open();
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

	private back = (): void => {
		this.gone = true;
		disconnect();
		nav.toMenu();
	};

	private async open(): Promise<void> {
		if (this.busy || this.gone) return;
		clearInterval(this.timer);
		this.status = 'connecting';
		this.listFailed = false;
		this.rooms = null;
		this.requestUpdate();
		try {
			if (!(await connect())) return;
		} catch (err) {
			if (this.gone) return;
			this.status = 'failed';
			this.failure = err instanceof Error ? err.message : String(err);
			this.requestUpdate();
			void AlertPanel.alert(html`${t(this.failure)} ${t('Manual connection works without it.')}`);
			return;
		}
		if (this.gone) return;
		this.ready();
	}

	private ready(): void {
		this.status = 'ready';
		this.requestUpdate();
		if (this.room) {
			const id = this.room;
			this.room = '';
			forgetLink();
			void this.enter(id);
		}
		this.listen();
	}

	private listen(): void {
		clearInterval(this.timer);
		this.timer = window.setInterval(() => void this.refresh(), REFRESH_MS);
		void this.refresh();
	}

	private refresh = async (): Promise<void> => {
		const l = lobby();
		if (!l?.caps.listRooms || this.busy || this.gone) return;
		try {
			const rooms = await l.listRooms();
			if (this.gone || lobby() !== l) return;
			this.rooms = rooms;
			this.listFailed = false;
		} catch (err) {
			if (this.gone || lobby() !== l) return;
			console.warn('Could not load the online room list', err);
			this.listFailed = true;
		}
		this.requestUpdate();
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
		if (this.busy || this.gone) return;
		this.busy = true;
		this.requestUpdate();
		let connected: boolean;
		try {
			connected = !!(await connectManually());
		} catch (err) {
			if (!this.gone) this.manualHostFailed(err);
			return;
		} finally {
			this.busy = false;
			this.requestUpdate();
		}
		if (!connected || this.gone) return;
		await this.openRoom({ name: defaultRoomName(), visibility: 'private', password: '' });
	}

	private manualHostFailed(err: unknown): void {
		this.status = 'failed';
		this.failure = t2('Could not open a room.');
		explainFailure(err, (why) => t('Could not open a room: {{why}}', { why }));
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
		this.requestUpdate();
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
			if (this.gone || lobby() !== l) return;
			sfx('click');
			nav.toRoom();
		} catch (err) {
			if (this.gone || lobby() !== l) return;
			this.busy = false;
			this.requestUpdate();
			if (l.caps.listRooms) explainFailure(err, (why) => t('Could not open a room: {{why}}', { why }));
			else this.manualHostFailed(err);
		}
	}

	private enter = async (id: string, locked = false): Promise<void> => {
		const l = lobby();
		if (!l || this.busy) return;
		this.busy = true;
		this.requestUpdate();
		try {
			await enterRoom(l, id, locked);
			if (this.gone || lobby() !== l) return;
			sfx('click');
			nav.toRoom();
		} catch (err) {
			if (this.gone || lobby() !== l) return;
			this.busy = false;
			this.requestUpdate();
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
			return html`<span class="text-amber-300">${t(this.failure)}</span>`;
		if (this.listFailed)
			return html`<span class="text-amber-300">${t('Could not load the room list. Retrying…')}</span>`;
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
		if (!ready || !this.rooms?.length)
			return html`<div class="${box} items-center justify-center px-6 text-center text-[1.2rem] text-white/60">
				${this.listFailed
					? ''
					: !ready || !this.rooms
						? t('Connecting…')
						: t('No rooms are open. Open one and tell a friend.')}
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
		if (this.status === 'unsupported') return null;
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
