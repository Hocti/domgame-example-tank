// The balance files on this machine: read once before the game starts, and again on F5 so the
// owner can edit a CSV — or a stage file of `assets/stages/` — and feel the change without restarting. What the files mean and how they
// are checked is `game/tuning.ts`.
//
// A networked match must not change its numbers half-way, so F5 does nothing while this machine
// is in an online lobby. Ctrl+F5 still reloads the page.
import { assetUrl } from 'platform_env';
import { applyTuning, TUNING_FILES, TuningError, type TuningText } from './game/tuning';
import { lobby } from './net/online';
import { applyStages } from './game/stages';
import { readStages } from './stages';

async function readFiles(): Promise<TuningText> {
	const texts = await Promise.all(
		TUNING_FILES.map(async (file) => {
			const reply = await fetch(assetUrl(`tuning/${file}.csv`), { cache: 'no-store' });
			if (!reply.ok) throw new TuningError(`${file}.csv could not be read (${reply.status})`);
			return [file, await reply.text()] as const;
		})
	);
	return Object.fromEntries(texts) as TuningText;
}

/** Before anything is on screen. A file that cannot be read or is wrong stops the game, loudly. */
export async function loadTuning(): Promise<void> {
	applyTuning(await readFiles());
}

/** F5: read the files again. On a mistake the numbers in play stay as they were, and the note says where. */
export function listenForTuningReload(): void {
	window.addEventListener('keydown', (e) => {
		if (e.key !== 'F5' || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
		e.preventDefault();
		if (e.repeat) return;
		if (lobby()) {
			note('Balance files are not reloaded while online: every machine must play the same numbers.', false);
			return;
		}
		Promise.all([readFiles(), readStages()])
			.then(([tuning, stages]) => {
				applyTuning(tuning);
				applyStages(stages);
			})
			.then(
				() =>
					note(
						'Balance and stage files reloaded. Tank HP, block HP and stages change from the next match.',
						true
					),
				(err: unknown) => note(`Balance files not reloaded — ${(err as Error).message}`, false)
			);
	});
}

let shown: HTMLElement | undefined;

/** A line across the top of the screen for a few seconds. A developer's surface: English only. */
function note(text: string, ok: boolean): void {
	shown?.remove();
	const el = document.createElement('div');
	el.textContent = text;
	el.style.cssText = `position:fixed;left:50%;top:1rem;transform:translateX(-50%);z-index:9999;max-width:90vw;padding:.6rem 1rem;border-radius:.5rem;font:600 15px system-ui;color:#fff;pointer-events:none;background:${ok ? 'rgba(20,110,60,.92)' : 'rgba(150,30,30,.95)'}`;
	document.body.appendChild(el);
	shown = el;
	setTimeout(() => el.remove(), ok ? 2500 : 8000);
}
