import { DguButton, html, register } from 'domgameui';
import { isElectron, openExternal } from 'platform_env';
import { t } from '../i18n';

const github = 'https://github.com/Hocti/domgame';
const discord = 'https://discord.com/channels/1587293072536895679/1587293184055050341';

export class ProjectLink extends DguButton {
	static readonly tag = 'app-project-link';

	community = false;

	onPress(): boolean {
		openExternal(this.community ? discord : github);
		return true;
	}

	private follow = (event: MouseEvent): void => {
		if (!isElectron()) return;
		event.preventDefault();
		this.onPress();
	};

	render() {
		return html`<a
				class="tank-project-anchor"
				href=${this.community ? discord : github}
				target="_blank"
				rel="noopener noreferrer"
				aria-describedby=${this.community ? '' : 'tank-project-about'}
				@click=${this.follow}
			>
				${
					this.community
						? t('Discord')
						: html`<svg class="tank-github-mark" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
									<path
										d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656"
									/>
								</svg>
								${t('Domgame on GitHub')}`
				} <span aria-hidden="true">↗</span>
			</a>
			${
				this.community
					? ''
					: html`<div class="tank-project-about" id="tank-project-about">
							<p>
								${t('Tank! is a Domgame demo. It shows how to build gamepad-controlled interfaces from DOM elements, including separate cursors for local multiplayer.')}
							</p>
							<p>
								${t('It also demonstrates direct peer-to-peer play across multiple machines, with multiple players per machine, rollback netcode, and voice chat.')}
							</p>
							<p>
								${t('Both systems were built before AI was part of the workflow. The UI already supported gamepads and multiplayer. More recently, AI helped refine and expand it substantially.')}
							</p>
							<p>${t('Like it? Give Domgame a star on GitHub.')}</p>
						</div>`
			}`;
	}

	// Native link clicks already follow the href, while pad confirm uses onPress().
	protected firstUpdated(): void {}
}
register(ProjectLink);
