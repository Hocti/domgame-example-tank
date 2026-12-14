/// <reference types="node" />
// Every test plays the numbers and the stages the game ships with: `assets/tuning/*.csv` and
// `assets/stages/*.json`, read from disk.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { applyStages } from '../src/game/stages';
import { applyTuning, TUNING_FILES, type TuningText } from '../src/game/tuning';

applyTuning(
	Object.fromEntries(
		TUNING_FILES.map((f) => [f, readFileSync(join(process.cwd(), 'assets', 'tuning', `${f}.csv`), 'utf8')])
	) as TuningText
);

const stageDir = join(process.cwd(), 'assets', 'stages');
applyStages(
	readdirSync(stageDir)
		.filter((name) => name.endsWith('.json'))
		.sort()
		.map((name) => ({ name, text: readFileSync(join(stageDir, name), 'utf8') }))
);
