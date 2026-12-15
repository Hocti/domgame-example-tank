// What a room is, asked before it is opened: its name, who can find it, and whether a password is
// asked for. None of the three can be changed afterwards.
import { UIMaster, register, html } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import type { RoomVisibility } from '@domgame-netkit/netlobby';
import { isElectron } from 'platform_env';
import { sfx } from '../audio/sfx';
import { TextPrompt } from '../components/TextPrompt';
import { t, t2 } from '../i18n';
import { playerName } from '../net/online';
import { PANEL_STYLE } from './panelStyle';
import { MAX_PASSWORD } from './roomLink';
import { AnimPanel } from './transitions';
import '../components';

const MAX_ROOM_NAME = 32;

export type NewRoom = { name: string; visibility: RoomVisibility; password: string };

export function defaultRoomName(): string {
	return t('{{who}}’s room', { who: playerName() });
}

export class CreateRoomPanel extends AnimPanel {
	static readonly tag = 'app-create-room';
	static suspendOnExit = false;

	private room: NewRoom = {
		name: defaultRoomName(),
		visibility: 'public',
		password: '',
	};
	private answered = false;
	answer: (room: NewRoom | null) => void = () => {};

	/** Null when the player thought better of it. */
	static ask(): Promise<NewRoom | null> {
		const panel = document.createElement(CreateRoomPanel.tag) as CreateRoomPanel;
		return new Promise((resolve) => {
			panel.answer = resolve;
			void UIMaster.instance.showPanel(panel as never);
		});
	}

	connectedCallback(): void {
		this.style.cssText = PANEL_STYLE;
		super.connectedCallback();
	}

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			sfx('back');
			void this.close();
			return true;
		}
		return super.captureInput(ip);
	}

	override async close(): Promise<void> {
		await super.close();
		this.settle(null);
	}

	private settle(room: NewRoom | null): void {
		if (this.answered) return;
		this.answered = true;
		this.answer(room);
	}

	private set(patch: Partial<NewRoom>): void {
		this.room = { ...this.room, ...patch };
		this.requestUpdate();
	}

	private rename = (): void => {
		void TextPrompt.ask({ heading: t('Name of the room'), value: this.room.name, maxLength: MAX_ROOM_NAME }).then(
			(name) => name && this.set({ name })
		);
	};

	private setPassword = (): void => {
		void TextPrompt.ask({
			heading: t('Password of the room. Leave it empty for none.'),
			value: this.room.password,
			maxLength: MAX_PASSWORD,
			optional: true,
		}).then((password) => password !== null && this.set({ password }));
	};

	private onVisibility = (): void => {
		const { value } = this.querySelector('app-select[name=visibility]') as unknown as { value: string };
		this.set({ visibility: value === t('Private') ? 'private' : 'public' });
	};

	private open = (): void => {
		const { room } = this;
		this.answered = true;
		void this.close().then(() =>
			this.answer({ ...room, password: room.visibility === 'public' ? room.password : '' })
		);
	};

	render() {
		const { name, visibility, password } = this.room;
		const row = (label: string, value: string) =>
			html`<span class="flex max-w-[32rem] gap-3"
				><span class="shrink-0 opacity-70">${label}</span><span class="truncate">${value}</span></span
			>`;
		return html`<div class="w-[38rem] max-w-full">
			<h2 class="mb-5 text-center text-[2rem] font-black">${t('Open a room')}</h2>
			<app-list class="block text-[1.25rem]">
				<app-btn name="name" help=${t2('Needs a keyboard.')} @callback=${this.rename}
					>${row(t('Room name'), name)}</app-btn
				>
				<app-select
					name="visibility"
					options=${[t('Public'), t('Private')].join(',')}
					value=${visibility === 'private' ? t('Private') : t('Public')}
					@callback=${this.onVisibility}
					>${t('Who can find it')}</app-select
				>
				${
					visibility === 'public'
						? html`<app-btn name="password" help=${t2('Needs a keyboard.')} @callback=${this.setPassword}
								>${row(t('Password'), password || t('None'))}</app-btn
							>`
						: ''
				}
				<p class="min-h-[3.4rem] px-1 text-[1rem] leading-snug text-white/65">
					${
						visibility === 'private'
							? isElectron()
								? t('Not in the room list. Only players you give the room code to can come in.')
								: t('Not in the room list. Only players you give the link to can come in.')
							: t(
									'Everyone sees it in the room list. With a password, only those who know it can come in.'
								)
					}
				</p>
				<app-btn name="open" @callback=${this.open}>${t('Open the room')}</app-btn>
				<app-btn name="cancel" @callback=${() => void this.close()}>${t('Cancel')}</app-btn>
			</app-list>
		</div>`;
	}
}
register(CreateRoomPanel);
