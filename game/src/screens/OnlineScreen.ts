// Online, step one: the rooms other players have opened, and the button that opens one.
//
// Nothing here is a connection to another player yet — the list comes from the signalling server.
// Joining a room is what opens the link to its host.
import { AlertPanel, register, html } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import type { RoomBrief } from '@domgame-netkit/netlobby';
import { signalBaseUrl } from '@domgame-netkit/netsignal';
import { sfx } from '../audio/sfx';
import { TextPrompt } from '../components/TextPrompt';
import { t, t2 } from '../i18n';
import { nav } from '../app';
import { SIGNAL_SERVER } from '../identity';
import { getRecipe } from '../game/maps';
import { MAX_TANKS } from '../game/matchSetup';
import {
	connect,
	disconnect,
	encodeSetup,
	NET_DEFAULTS,
	lobby,
	playerName,
	readSetup,
	setHostLevel,
	signalServer,
} from '../net/online';
import { settings } from '../store/settings';
import { AnimScreen } from './transitions';
import '../components';

/** How often the list is read again. */
const REFRESH_MS = 4000;
/** As many rooms as the list shows without scrolling. */
const MAX_ROWS = 8;

/** Why a join failed, in the player's words. Untranslated. */
const JOIN_ERRORS: Record<string, string> = {
	room_full: t2('That room is full.'),
	room_locked: t2('That room is in a match. Try again when it is over.'),
	room_gone: t2('That room has closed.'),
	peer_unreachable: t2('Could not connect to that room’s host. A router or firewall between you is blocking it.'),
	banned: t2('You were removed from that room.'),
};

export class OnlineScreen extends AnimScreen {
	static readonly tag = 'app-online';
	static suspendOnExit = false;

	private status: 'connecting' | 'ready' | 'failed' = 'connecting';
	private failure = '';
	private rooms: RoomBrief[] = [];
	/** True while a room is being opened or joined: one thing at a time. */
	private busy = false;
	private timer = 0;
	private gone = false;

	connectedCallback(): void {
		super.connectedCallback();
		if (lobby() && !lobby()!.room) {
			this.status = 'ready';
			this.listen();
		} else void this.open();
	}

	disconnectedCallback(): void {
		this.gone = true;
		clearInterval(this.timer);
		super.disconnectedCallback();
	}

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			this.back();
			return true;
		}
		return super.captureInput(ip);
	}

	private back = (): void => {
		disconnect();
		nav.toMenu();
	};

	private async open(): Promise<void> {
		this.status = 'connecting';
		this.requestUpdate();
		try {
			await connect();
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
	}

	private listen(): void {
		clearInterval(this.timer);
		this.timer = window.setInterval(() => void this.refresh(), REFRESH_MS);
		void this.refresh();
	}

	private refresh = async (): Promise<void> => {
		const l = lobby();
		if (!l || this.busy) return;
		try {
			this.rooms = (await l.listRooms()).slice(0, MAX_ROWS);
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

	private changeServer = (): void => {
		void TextPrompt.ask({ heading: t('Server address'), value: signalServer(), maxLength: 80 }).then((address) => {
			const base = address && signalBaseUrl(address);
			if (!base || base === signalServer()) return;
			// The game's own server is the absence of a choice, so a later change of it is followed.
			settings.set({ online: { server: base === SIGNAL_SERVER ? '' : base } });
			void this.open();
		});
	};

	private create = async (): Promise<void> => {
		const l = lobby();
		if (!l || this.busy) return;
		this.busy = true;
		const v = settings.get().versus;
		setHostLevel(undefined);
		try {
			await l.createRoom({
				name: t('{{who}}’s room', { who: playerName() }),
				maxMembers: MAX_TANKS,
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
			void AlertPanel.alert(html`${t('Could not open a room: {{why}}', { why: (err as Error).message })}`);
		}
	};

	private join = async (room: RoomBrief): Promise<void> => {
		const l = lobby();
		// A mouse presses a locked row too: the room is asked again, not the cursor.
		if (!l || this.busy || !room.joinable) return;
		this.busy = true;
		this.requestUpdate();
		try {
			await l.joinRoom(room.id);
			sfx('click');
			nav.toRoom();
		} catch (err) {
			this.busy = false;
			const e = err as { code?: string; message?: string };
			const known = JOIN_ERRORS[e.code ?? ''];
			void AlertPanel.alert(html`${known ? t(known) : t('Could not join: {{why}}', { why: e.message ?? '' })}`);
			void this.refresh();
		}
	};

	private roomLine(room: RoomBrief): string {
		const setup = readSetup(room);
		const map = setup ? setup.levelName || t(getRecipe(setup.mapId).name) : '';
		return `${room.name} · ${map} · ${room.memberCount}/${room.maxMembers}`;
	}

	render() {
		const ready = this.status === 'ready';
		return html`<div class="absolute inset-0 flex flex-col items-center justify-center gap-4 pb-20">
			<h2 class="text-[2.4rem] font-black">${t('Online')}</h2>
			<p class="h-[1.6rem] text-[1.1rem] text-white/75">
				${
					this.status === 'connecting'
						? t('Connecting…')
						: this.status === 'failed'
							? html`<span class="text-amber-300">${t(this.failure)}</span>`
							: this.busy
								? t('Connecting to the room…')
								: t('Playing as {{name}}', { name: playerName() })
				}
			</p>
			<app-list class="block w-[44rem] text-[1.3rem]">
				${
					this.status === 'failed'
						? html`<app-btn name="retry" @callback=${() => void this.open()}>${t('Try again')}</app-btn>`
						: ''
				}
				<app-btn
					name="create"
					?lock=${!ready || this.busy}
					lockhelp=${t2('Not connected yet.')}
					help=${t2('Open a room of your own. Your machine is the room: it closes when you leave.')}
					@callback=${() => void this.create()}
					>${t('Open a room')}</app-btn
				>
				${this.rooms.map(
					(room) =>
						html`<app-btn
							name=${`room-${room.id}`}
							?lock=${!room.joinable || this.busy}
							lockhelp=${t2('Full, or in a match.')}
							help=${t2('Join this room.')}
							@callback=${() => void this.join(room)}
							>${this.roomLine(room)}</app-btn
						>`
				)}
				${
					ready && this.rooms.length === 0
						? html`<div class="px-4 py-2 text-center text-[1.1rem] text-white/50">
								${t('No rooms are open. Open one and tell a friend.')}
							</div>`
						: ''
				}
				<app-btn
					name="name"
					?lock=${!ready || this.busy}
					lockhelp=${t2('Not connected yet.')}
					help=${t2('The name other players see. Needs a keyboard.')}
					@callback=${this.rename}
					>${t('Change name')}</app-btn
				>
				<app-btn
					name="server"
					?lock=${this.busy}
					help=${t2('Where rooms are listed. Leave it alone unless someone gave you another address. Needs a keyboard.')}
					@callback=${this.changeServer}
					>${t('Server')}: ${new URL(signalServer()).host}</app-btn
				>
				<app-btn name="back" @callback=${this.back}>${t('Back')}</app-btn>
			</app-list>
		</div>`;
	}
}
register(OnlineScreen);
