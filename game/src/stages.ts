// The campaign's stage files on this machine: read once before the game starts, and again on F5
// with the balance files. What a stage file holds is `game/levels.ts`'s `LevelDef`.
import { assetUrl, assets } from 'platform_env';
import { applyStages } from './game/stages';

export async function readStages(): Promise<{ name: string; text: string }[]> {
	const files = assets()
		.files('stages', { includeExt: ['json'] })
		.sort((a, b) => a.name.localeCompare(b.name));
	return Promise.all(
		files.map(async (file) => {
			const reply = await fetch(assetUrl(file.path), { cache: 'no-store' });
			if (!reply.ok) throw new Error(`${file.name} could not be read (${reply.status})`);
			return { name: file.name, text: await reply.text() };
		})
	);
}

export async function loadStages(): Promise<void> {
	applyStages(await readStages());
}
