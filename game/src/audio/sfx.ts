// Placeholder sound: every effect is a short synthesised tone, so the game ships no audio files
// yet. Presentation only — nothing here is read back by the simulation.
import { bossResource } from '../game/iconTextures';
import { settings } from '../store/settings';

export type SfxName =
	| 'select'
	| 'click'
	| 'back'
	| 'count'
	| 'go'
	| 'shot'
	| 'beam'
	| 'flame'
	| 'rail'
	| 'swing'
	| 'hit'
	| 'chip'
	| 'clink'
	| 'break'
	| 'pickup'
	| 'buy'
	| 'deny'
	| 'grab'
	| 'throw'
	| 'land'
	| 'boom'
	| 'blast'
	| 'burn'
	| 'zap'
	| 'dash'
	| 'jump'
	| 'gear'
	| 'turret'
	| 'ride'
	| 'warp'
	| 'alarm'
	| 'windup'
	| 'lock'
	| 'weak'
	| 'win'
	| 'lose';

type BossSound = 'windup' | 'weak';
type Tone = { wave: OscillatorType | 'noise'; from: number; to: number; ms: number; gain: number };

const TONES: Record<Exclude<SfxName, BossSound>, Tone> = {
	select: { wave: 'square', from: 660, to: 660, ms: 30, gain: 0.05 },
	click: { wave: 'square', from: 520, to: 880, ms: 70, gain: 0.08 },
	back: { wave: 'square', from: 520, to: 300, ms: 70, gain: 0.08 },
	count: { wave: 'sine', from: 440, to: 440, ms: 120, gain: 0.15 },
	go: { wave: 'sine', from: 880, to: 880, ms: 300, gain: 0.15 },
	shot: { wave: 'square', from: 420, to: 140, ms: 70, gain: 0.07 },
	beam: { wave: 'sawtooth', from: 900, to: 860, ms: 110, gain: 0.04 },
	flame: { wave: 'noise', from: 1, to: 1, ms: 120, gain: 0.06 },
	rail: { wave: 'sawtooth', from: 2400, to: 200, ms: 380, gain: 0.14 },
	swing: { wave: 'noise', from: 1, to: 1, ms: 90, gain: 0.1 },
	hit: { wave: 'triangle', from: 220, to: 90, ms: 90, gain: 0.14 },
	chip: { wave: 'noise', from: 1, to: 1, ms: 40, gain: 0.05 },
	clink: { wave: 'square', from: 1500, to: 1200, ms: 30, gain: 0.04 },
	break: { wave: 'noise', from: 1, to: 1, ms: 170, gain: 0.14 },
	pickup: { wave: 'sine', from: 700, to: 1300, ms: 110, gain: 0.12 },
	buy: { wave: 'sine', from: 900, to: 1700, ms: 200, gain: 0.12 },
	deny: { wave: 'square', from: 180, to: 150, ms: 150, gain: 0.08 },
	grab: { wave: 'triangle', from: 200, to: 420, ms: 110, gain: 0.12 },
	throw: { wave: 'triangle', from: 420, to: 160, ms: 160, gain: 0.12 },
	land: { wave: 'noise', from: 1, to: 1, ms: 130, gain: 0.13 },
	boom: { wave: 'noise', from: 1, to: 1, ms: 520, gain: 0.3 },
	blast: { wave: 'noise', from: 1, to: 1, ms: 420, gain: 0.3 },
	burn: { wave: 'noise', from: 1, to: 1, ms: 80, gain: 0.05 },
	zap: { wave: 'square', from: 90, to: 120, ms: 140, gain: 0.08 },
	dash: { wave: 'triangle', from: 300, to: 700, ms: 140, gain: 0.1 },
	jump: { wave: 'sine', from: 300, to: 900, ms: 220, gain: 0.12 },
	gear: { wave: 'square', from: 700, to: 500, ms: 90, gain: 0.07 },
	turret: { wave: 'square', from: 300, to: 110, ms: 90, gain: 0.07 },
	ride: { wave: 'square', from: 300, to: 600, ms: 260, gain: 0.1 },
	warp: { wave: 'sine', from: 300, to: 1500, ms: 260, gain: 0.12 },
	alarm: { wave: 'sawtooth', from: 300, to: 600, ms: 500, gain: 0.1 },
	lock: { wave: 'square', from: 1100, to: 1100, ms: 70, gain: 0.07 },
	win: { wave: 'sine', from: 520, to: 1040, ms: 500, gain: 0.15 },
	lose: { wave: 'sine', from: 400, to: 130, ms: 600, gain: 0.15 },
};

/** Effects a held weapon raises every few frames; each is rate-limited to one per this many ms. */
const MIN_GAP_MS = 45;

let ctx: AudioContext | undefined;
let noise: AudioBuffer | undefined;
const lastAt = new Map<SfxName, number>();

function context(): AudioContext | undefined {
	if (typeof AudioContext === 'undefined') return undefined;
	ctx ??= new AudioContext();
	if (ctx.state === 'suspended') void ctx.resume();
	return ctx;
}

function noiseBuffer(ac: AudioContext): AudioBuffer {
	if (noise) return noise;
	noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
	const data = noise.getChannelData(0);
	for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
	return noise;
}

export function sfx(name: SfxName): void {
	const volume = settings.get().audio.se / 100;
	const ac = volume > 0 ? context() : undefined;
	if (!ac) return;
	const now = ac.currentTime;
	if (now * 1000 - (lastAt.get(name) ?? -Infinity) < MIN_GAP_MS) return;
	lastAt.set(name, now * 1000);

	const tone =
		name === 'windup' || name === 'weak' ? bossResource<Record<BossSound, Tone>>('sounds.json')[name] : TONES[name];
	const end = now + tone.ms / 1000;
	const gain = ac.createGain();
	gain.gain.setValueAtTime(tone.gain * volume, now);
	gain.gain.exponentialRampToValueAtTime(0.0001, end);
	gain.connect(ac.destination);

	if (tone.wave === 'noise') {
		const src = ac.createBufferSource();
		src.buffer = noiseBuffer(ac);
		src.connect(gain);
		src.start(now);
		src.stop(end);
		return;
	}
	const osc = ac.createOscillator();
	osc.type = tone.wave;
	osc.frequency.setValueAtTime(tone.from, now);
	osc.frequency.linearRampToValueAtTime(tone.to, end);
	osc.connect(gain);
	osc.start(now);
	osc.stop(end);
}
