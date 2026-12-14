import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { CapturedUiPartShot, UiPartSaveProof } from './factoryRunUiPartCapture.types';
import { requireUiPartProof } from './factoryRunUiPartInspect';
import { uiScreenshotTargetKind, uiScreenshotViewportForSize } from './factoryRunUiScreenshotProof';

const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

/** Save captured screenshots from a failed render/eye check so operators can always inspect what failed. */
export function saveFailedUiPartShots(
	outDir: string,
	shots: readonly { width: number; height: number; bytes: Buffer; sha256: string }[],
	part: string,
	state = 'default'
): string[] {
	if (!shots.length) return [];
	const safe = (v: string) => v.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60) || 'part';
	const dir = join(outDir, 'failed-states', safe(part), safe(state));
	mkdirSync(dir, { recursive: true });
	const written: string[] = [];
	for (const shot of shots) {
		const file = join(dir, `${shot.width}.png`);
		writeFileSync(file, shot.bytes, { mode: 0o600 });
		written.push(file);
	}
	return written;
}

export function saveUiPart(outDir: string, shots: CapturedUiPartShot[], proof: UiPartSaveProof) {
	// The eye adapter requires exactly part-XXXXXX. Label each verified set inside its folder.
	const dir = mkdtempSync(join(outDir, 'part-'));
	const capturedAt = proof.capturedAt ?? new Date().toISOString();
	const state = proof.state?.trim() || 'default';
	const targetKind = uiScreenshotTargetKind(proof.target);
	const screenshots = shots.map(({ bytes, fullPage, ...shot }) => {
		const path = join(dir, shot.width + '.png');
		writeFileSync(path, bytes, { flag: 'wx' });
		requireUiPartProof(sha256(readFileSync(path)) === shot.sha256, 'Capture digest mismatch');
		let fullMeta: Record<string, unknown> = {};
		if (fullPage) {
			const fullPath = join(dir, shot.width + '-full.png');
			writeFileSync(fullPath, fullPage.bytes, { flag: 'wx' });
			requireUiPartProof(sha256(readFileSync(fullPath)) === fullPage.sha256, 'Full-page capture digest mismatch');
			fullMeta = {
				fullPagePath: fullPath,
				fullPageSha256: fullPage.sha256,
				fullPageWidth: fullPage.width,
				fullPageHeight: fullPage.height
			};
		}
		const viewport = uiScreenshotViewportForSize(shot.width, shot.height);
		return {
			...shot,
			path,
			bytes: bytes.length,
			...fullMeta,
			targetKind,
			targetId: proof.part,
			target: proof.target,
			state,
			...(viewport ? { viewport } : {}),
			capturedAt,
			...(proof.capturedHost ? { capturedHost: proof.capturedHost } : {}),
			...(proof.buildId ? { buildId: proof.buildId } : {}),
			...(proof.projectId ? { projectId: proof.projectId } : {}),
			...(proof.codeSha256 ? { codeSha256: proof.codeSha256 } : {}),
			...(proof.planSha256 ? { planSha256: proof.planSha256 } : {})
		};
	});
	const label = basename(proof.target, '.svelte') + '.json';
	writeFileSync(join(dir, label), JSON.stringify({ ...proof, screenshots }, null, 2), { flag: 'wx' });
	return screenshots;
}
