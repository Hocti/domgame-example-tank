import { AlertPanel, html, register, UIMaster } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { copyText, type ConnectionDetails } from 'connectpanel';
import { probeTurn, turnIceServer } from '@domgame-netkit/netlobby';
import { readRoomCode, SignalClient, signalBaseUrl } from '@domgame-netkit/netsignal';
import { GAME_VERSION, SIGNAL_SERVER } from '../identity';
import { canPlayOnline, gameKey } from '../net/online';
import { t } from '../i18n';
import { setSavedHost, type RoomQuery, type SavedHost } from '../store/roomHistory';
import type { RoomBrief } from '@domgame-netkit/netlobby';
import { TextPrompt } from '../components/TextPrompt';
import { ChoicePanel } from './ChoicePanel';
import { SCROLL_PANEL_STYLE } from './panelStyle';
import { AnimPanel } from './transitions';

export const defaultQuery: RoomQuery = { text: '', sort: 'default', filter: 'all' };

export function describeQuery(query: RoomQuery) {
	return [
		query.text,
		query.filter === 'all' ? '' : filterLabels()[query.filter],
		query.sort === 'default' ? '' : sortLabels()[query.sort],
	]
		.filter(Boolean)
		.join(' · ');
}

function filterLabels() {
	return {
		all: t('All rooms'),
		open: t('Accepting players'),
		unlocked: t('No password'),
		waiting: t('Waiting in lobby'),
		playing: t('Playing'),
	};
}
function sortLabels() {
	return { default: t('Default'), name: t('Room name'), players: t('Most players'), space: t('Most free devices') };
}
export async function queryRooms(query: RoomQuery, watch?: (id: string) => void): Promise<RoomQuery> {
	const action = await ChoicePanel.ask(t('Find rooms'), [
		{ name: 'search', label: t('Search name or ID') },
		{ name: 'filter', label: t('Filter') + ' · ' + filterLabels()[query.filter] },
		{ name: 'sort', label: t('Sort') + ' · ' + sortLabels()[query.sort] },
		...(watch
			? [
					{
						name: 'watch',
						label: t('Notify by room code'),
						help: t('Keep the Online screen open to receive the alert.'),
					},
				]
			: []),
		{ name: 'reset', label: t('Reset') },
	]);
	if (action === 'watch' && watch) {
		const text = await TextPrompt.ask({ heading: t('Room code or invite link'), maxLength: 1024 });
		if (text) {
			const id = readRoomCode(text);
			if (id) watch(id);
			else await AlertPanel.alert(html`${t('Invalid room code.')}`);
		}
	}
	if (action === 'search') {
		const text = await TextPrompt.ask({
			heading: t('Search name or ID'),
			value: query.text,
			maxLength: 32,
			optional: true,
		});
		return { ...query, text: text ?? query.text };
	}
	if (action === 'filter' || action === 'sort') {
		const labels = action === 'filter' ? filterLabels() : sortLabels();
		const key = await ChoicePanel.ask(
			action === 'filter' ? t('Filter') : t('Sort'),
			Object.entries(labels).map(([name, label]) => ({ name, label }))
		);
		if (key && Object.hasOwn(labels, key)) return { ...query, [action]: key };
	}
	return action === 'reset' ? defaultQuery : query;
}

// Only report enumerated outcomes, never arbitrary exceptions, server URLs or room details.
export async function diagnostics(details: ConnectionDetails, active: () => boolean) {
	const base = signalBaseUrl(details.server || SIGNAL_SERVER);
	const turn = turnIceServer(details.turn);
	const rtc = canPlayOnline();
	const start = performance.now();
	const directory = base
		? new SignalClient(base, gameKey())
				.list()
				.then(() => Math.round(performance.now() - start))
				.catch(() => null)
		: null;
	const relay = turn && rtc ? probeTurn(turn).catch(() => false) : null;
	const [ms, ok] = await Promise.all([directory, relay]);
	if (!active()) return;
	const result = (passed: boolean) => (passed ? t('OK') : t('Failed'));
	const text = [
		t('Tank!') + ' ' + GAME_VERSION,
		t('WebRTC data channel') + ' · ' + result(rtc),
		t('Room list') + ' · ' + (ms === null ? t('Unavailable') : t('{{ms}} ms', { ms })),
		t('TURN relay') + ' · ' + (!turn ? t('Not configured') : ok === null ? t('Unavailable') : result(ok)),
	].join('\n');
	const panel = html`<pre class="select-text text-left text-[1.1rem]">${text}</pre>`;
	if (
		await AlertPanel.confirm(
			html`${panel}
				<p>${t('Copy diagnostics?')}</p>`
		)
	) {
		if (await copyText(text)) await AlertPanel.alert(html`${t('Copied')}`);
		else await AlertPanel.alert(html`${t('Could not copy. Select the text and copy it yourself.')}${panel}`);
	}
}

type SavedHostRooms = { host: SavedHost; rooms: RoomBrief[] };

export class SavedRoomsPanel extends AnimPanel {
	static readonly tag = 'app-saved-rooms';
	static suspendOnExit = false;
	private entries: SavedHostRooms[] = [];
	private answer: (room?: RoomBrief) => void = () => {};
	private chosen?: RoomBrief;

	static ask(entries: SavedHostRooms[]): Promise<RoomBrief | undefined> {
		const panel = document.createElement(this.tag) as SavedRoomsPanel;
		panel.entries = entries;
		return new Promise((resolve) => {
			panel.answer = resolve;
			void UIMaster.instance.showPanel(panel as never);
		});
	}

	connectedCallback() {
		this.style.cssText = SCROLL_PANEL_STYLE;
		super.connectedCallback();
	}
	captureInput(ip: Input) {
		if (!NO(ip)) return super.captureInput(ip);
		void this.close();
		return true;
	}
	override async close() {
		await super.close();
		this.answer(this.chosen);
	}
	private unsave(host: SavedHost) {
		setSavedHost(host, false);
		this.entries = this.entries.filter((entry) => entry.host.id !== host.id);
		this.requestUpdate();
	}
	render() {
		return html`<div class="flex h-full w-[36rem] max-w-full flex-col gap-3">
			<h2 class="text-center text-[1.8rem] font-black">${t('Saved rooms')}</h2>
			<div class="min-h-0 flex-1">
				<app-scroll class="text-[1.2rem]">
					${this.entries.length ? '' : html`<p>${t('Save a host from the player panel after joining their room.')}</p>`}
					${this.entries.map(
						({ host, rooms }) =>
							html` <app-hori .template=${'minmax(0,1fr) auto'} .loopCursor=${false}>
								${
								rooms.length
									? html`<app-list
											>${rooms.map(
												(room) =>
													html`<app-btn
														name=${'saved-' + room.id}
														@callback=${() => {
															this.chosen = room;
															void this.close();
														}}
														>${host.name} · ${room.name}</app-btn
													>`
											)}</app-list
										>`
									: html`<span>${host.name} · ${t('No room open')}</span>`
							}
								<app-btn name=${'unsave-' + host.id} @callback=${() => this.unsave(host)}
									>${t('Unsave room')}</app-btn
								>
							</app-hori>`
					)}
				</app-scroll>
			</div>
			<app-hori stretch class="mt-1 block shrink-0">
				<app-btn name="back" @callback=${() => void this.close()}>${t('Back')}</app-btn>
			</app-hori>
		</div>`;
	}
}
register(SavedRoomsPanel);
