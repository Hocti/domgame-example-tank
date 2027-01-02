import { CanvasTexture, MeshToonMaterial } from 'three';
import { sightRange, SIGHT_LINE_HALF } from '../ai';
import { DIR_X, DIR_Y } from '../tables';
import { clearShot } from '../world';
import type { TanksConst, TanksState } from '../types';

export function nightStage(stage?: number): boolean {
	return stage === 3 || stage === 7 || stage === 11 || stage === 13;
}

// Project one light map onto every solid surface. A patrol lane is a strip,
// not a cone. Sample across its width so a corner can block only part of it.
export class Searchlights {
	private canvas = document.createElement('canvas');
	private ctx = this.canvas.getContext('2d')!;
	readonly texture = new CanvasTexture(this.canvas);
	constructor(
		private c: TanksConst,
		material: MeshToonMaterial
	) {
		const { w, h } = c;
		const scale = Math.min(16, 1024 / Math.max(w, h));
		this.canvas.width = Math.ceil(w * scale);
		this.canvas.height = Math.ceil(h * scale);
		this.ctx.scale(this.canvas.width / w, this.canvas.height / h);
		this.texture.generateMipmaps = false;
		this.texture.flipY = false;
		material.onBeforeCompile = (shader) => {
			shader.uniforms.patrol = { value: this.texture };
			shader.vertexShader =
				'varying vec2 fieldUV;\n' +
				shader.vertexShader.replace(
					'#include <project_vertex>',
					`
 fieldUV = (instanceMatrix * vec4(transformed,1.)).xz / vec2(${w}.0,${h}.0);
 #include <project_vertex>`
				);
			shader.fragmentShader =
				'uniform sampler2D patrol; varying vec2 fieldUV;\n' +
				shader.fragmentShader.replace(
					'#include <opaque_fragment>',
					`
 vec3 pool = texture2D(patrol,fieldUV).rgb;
 outgoingLight += pool * (0.19 + diffuseColor.rgb * 1.2);
 #include <opaque_fragment>`
				);
		};
	}
	draw(s: TanksState, night: boolean) {
		const g = this.ctx,
			c = this.c;
		g.fillStyle = '#000';
		g.fillRect(0, 0, c.w, c.h);
		s.tanks.forEach((t, i) => {
			if (night && t.alive && !c.config.players[i]!.cpu) {
				const lamp = g.createRadialGradient(t.x, t.y, 0, t.x, t.y, 2.35);
				lamp.addColorStop(0, '#48738e');
				lamp.addColorStop(1, 'rgba(32,67,122,0)');
				g.fillStyle = lamp;
				g.fillRect(t.x - 2.35, t.y - 2.35, 4.7, 4.7);
			}
			const type = c.config.players[i]!.sight;
			if (!t.alive || !type) return;
			const alert = t.ai.alert > 0,
				r = sightRange(c, i, alert);
			g.save();
			g.translate(t.x, t.y);
			g.beginPath();
			if (alert || type === 'circle') g.arc(0, 0, r, 0, Math.PI * 2);
			else {
				g.rotate(Math.atan2(DIR_Y[t.body]!, DIR_X[t.body]!));
				g.moveTo(0, 0);
				for (const [along, across] of laneBoundary(s, c, i, r)) g.lineTo(along, across);
			}
			g.closePath();
			const color = alert ? '255,45,20' : '255,214,85';
			const glow = g.createRadialGradient(0, 0, 0, 0, 0, r);
			glow.addColorStop(0, 'rgba(' + color + ',1)');
			glow.addColorStop(1, 'rgba(' + color + ',0.43)');
			g.globalAlpha = night ? 0.79 : 0.15;
			g.fillStyle = glow;
			g.fill();
			g.globalAlpha = night ? 0.92 : 0.47;
			g.lineWidth = 0.065;
			g.strokeStyle = 'rgb(' + color + ')';
			g.stroke();
			g.restore();
		});
		this.texture.needsUpdate = true;
	}
}

// Trace each ray out from the same origin as AI sight. Subdivide the far
// edge more finely so a long lane still resolves narrow slots between walls.
export function laneBoundary(s: TanksState, c: TanksConst, i: number, range: number) {
	const t = s.tanks[i]!;
	const ux = DIR_X[t.body]!,
		uy = DIR_Y[t.body]!;
	const points: [number, number][] = [];
	const corner = Math.asin(Math.min(1, SIGHT_LINE_HALF / range));
	for (let j = -24; j <= 24; j++) {
		const a =
			Math.abs(j) <= 12
				? (corner * j) / 12
				: Math.sign(j) * (corner + ((Math.PI / 2 - corner) * (Math.abs(j) - 12)) / 12);
		const along = Math.cos(a),
			across = Math.sin(a);
		const dx = ux * along - uy * across,
			dy = uy * along + ux * across;
		const visible = (d: number) => clearShot(s, c, t.x, t.y, t.x + dx * d, t.y + dy * d);
		let hi = Math.min(range, SIGHT_LINE_HALF / Math.abs(across));
		let lo = 0;
		if (visible(hi)) lo = hi;
		else
			for (let step = 0; step < 7; step++) {
				const d = (lo + hi) / 2;
				if (visible(d)) lo = d;
				else hi = d;
			}
		points.push([along * lo, across * lo]);
	}
	return points;
}
