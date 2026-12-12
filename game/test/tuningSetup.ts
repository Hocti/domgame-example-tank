/// <reference types="node" />
// Every test plays the numbers the game ships with: `assets/tuning/*.csv`, read from disk.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyTuning, TUNING_FILES, type TuningText } from '../src/game/tuning';

applyTuning(
	Object.fromEntries(
		TUNING_FILES.map((f) => [f, readFileSync(join(process.cwd(), 'assets', 'tuning', `${f}.csv`), 'utf8')])
	) as TuningText
);
