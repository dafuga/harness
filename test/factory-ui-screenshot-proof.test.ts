import { createHash } from 'node:crypto';
import { readFileSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	UI_SCREENSHOT_HOST,
	UI_SCREENSHOT_VIEWPORTS,
	publishUiScreenshotIndex,
	uiScreenshotBuildId,
	uiScreenshotPlanStates,
	verifyUiScreenshotProofs
} from '../src/commands/development-tooling/factory-command/factoryRunUiScreenshotProof';
import { saveUiPart } from '../src/commands/development-tooling/factory-command/factoryRunUiPartCapture';
import { syntheticPng } from './support/syntheticPng';
import { withTempDir } from './support/temporary';

const page = 'packages/reports/src/built/pages/ProjectPageDetail.svelte';
const digest = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
function captureStateShots(
	outDir: string,
	meta: {
		target: string;
		part: string;
		planSha256: string;
		codeSha256: string;
		buildId: string;
		projectId: string;
		state: string;
		capturedAt?: string;
		capturedHost?: string;
	},
	viewports = UI_SCREENSHOT_VIEWPORTS
) {
	const shots = viewports.map((vp) => {
		const bytes = syntheticPng(vp.width, vp.height);
		const sha256 = digest(bytes);
		return {
			width: vp.width,
			height: vp.height,
			bytes,
			sha256,
			fullPage: { width: vp.width, height: vp.height, bytes, sha256 }
		};
	});
	return saveUiPart(outDir, shots, {
		...meta,
		capturedAt: meta.capturedAt ?? new Date().toISOString(),
		capturedHost: meta.capturedHost ?? UI_SCREENSHOT_HOST
	});
}

test('uiScreenshotPlanStates extracts applicable plan states and excludes notApplicable', () => {
	const states = uiScreenshotPlanStates({
		uiWiring: {
			states: [
				{ name: 'populated', when: 'items loaded', shows: 'cards' },
				{ name: 'empty', when: 'no items', shows: 'empty state' },
				{ name: 'pending approval', when: 'awaiting signoff', shows: 'approval banner' },
				{ name: 'offline', notApplicable: 'local only' }
			]
		}
	});
	expect(states).toEqual(['empty', 'pending approval', 'populated']);
	expect(uiScreenshotPlanStates({})).toBeUndefined();
});

const planSha256 = 'e'.repeat(64);
const codeSha256 = 'f'.repeat(64);
const buildId = uiScreenshotBuildId({ planSha256, codeSha256 });
const projectId = 'harness-test';
const expected = [
	{
		targetId: 'Detail',
		target: page,
		codeSha256,
		planSha256,
		buildId,
		projectId,
		states: ['populated']
	}
];
const meta = {
	target: page,
	part: 'Detail',
	planSha256,
	codeSha256,
	buildId,
	projectId,
	state: 'populated'
};
test('verifyUiScreenshotProofs rejects missing viewport, wrong host, stale, symlink and immutable drift', async () => {
	await withTempDir('ui-screenshot-proof-rejects-', async (outDir) => {
		// Missing tablet viewport
		captureStateShots(
			outDir,
			{
				...meta
			},
			[UI_SCREENSHOT_VIEWPORTS[0], UI_SCREENSHOT_VIEWPORTS[2]]
		);
		expect(() => verifyUiScreenshotProofs({ outDir, expected })).toThrow(
			/Missing screenshot proof for Detail populated tablet/
		);
	});
});
test('Wrong host fails closed', async () => {
	await withTempDir('ui-screenshot-proof-host-', async (hostDir) => {
		captureStateShots(hostDir, {
			...meta,
			capturedHost: 'primary-mac'
		});
		expect(() => verifyUiScreenshotProofs({ outDir: hostDir, expected })).toThrow(
			/Mismatched screenshot proof for Detail populated desktop/
		);
	});
});
test('Stale timestamp fails closed', async () => {
	await withTempDir('ui-screenshot-proof-stale-', async (staleDir) => {
		const oldTime = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
		captureStateShots(staleDir, {
			...meta,
			capturedAt: oldTime
		});
		expect(() => verifyUiScreenshotProofs({ outDir: staleDir, expected })).toThrow(
			/Stale screenshot proof for Detail populated desktop/
		);
	});
});
test('Symlinked PNG fails closed', async () => {
	await withTempDir('ui-screenshot-proof-symlink-', async (symDir) => {
		const shots = captureStateShots(symDir, {
			...meta
		});
		const realCopy = join(symDir, 'outside.png');
		writeFileSync(realCopy, readFileSync(shots[0].path));
		unlinkSync(shots[0].path);
		symlinkSync(realCopy, shots[0].path);
		expect(() => verifyUiScreenshotProofs({ outDir: symDir, expected })).toThrow(
			/Missing screenshot proof for Detail populated desktop/
		);
	});
});
test('Immutable artifact index rejects differing re-publish', async () => {
	await withTempDir('ui-screenshot-proof-immutable-', async (immDir) => {
		captureStateShots(immDir, {
			...meta
		});
		const records = verifyUiScreenshotProofs({ outDir: immDir, expected });
		publishUiScreenshotIndex({ outDir: immDir, records, buildId, projectId });
		expect(() =>
			publishUiScreenshotIndex({ outDir: immDir, records, buildId: buildId + ':2', projectId })
		).toThrow(/already published differently/);
	});
});
