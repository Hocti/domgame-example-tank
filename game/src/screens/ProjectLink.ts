import { DguButton, html, register } from 'domgameui';
import { isElectron, openExternal } from 'platform_env';
import { t } from '../i18n';

const url = 'https://github.com/Hocti/domgame';

export class ProjectLink extends DguButton {
	static readonly tag = 'app-project-link';

	onPress(): boolean {
		openExternal(url);
		return true;
	}

	private follow = (event: MouseEvent): void => {
		if (!isElectron()) return;
		event.preventDefault();
		this.onPress();
	};

	render() {
		return html`<a class="tank-project-anchor" href=${url} target="_blank" rel="noopener noreferrer"
			aria-describedby="tank-project-about" @click=${this.follow}>
			${t('Domgame on GitHub')} <span aria-hidden="true">↗</span>
		</a>
		<div class="tank-project-about" id="tank-project-about">
			<p>${t('Tank! is a Domgame demo. It shows how to build gamepad-controlled interfaces from DOM elements, including separate cursors for local multiplayer.')}</p>
			<p>${t('It also demonstrates direct peer-to-peer play across multiple machines, with multiple players per machine, rollback netcode, and voice chat.')}</p>
			<p>${t('Both systems were built before AI was part of the workflow. The UI already supported gamepads and multiplayer. More recently, AI helped refine and expand it substantially.')}</p>
			<p>${t('Like it? Give Domgame a star on GitHub.')}</p>
		</div>`;
	}

	// Native link clicks already follow the href, while pad confirm uses onPress().
	protected firstUpdated(): void {}
}
register(ProjectLink);
