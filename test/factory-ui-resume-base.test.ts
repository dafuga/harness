import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { repairUiCode } from '../src/commands/development-tooling/factory-command/factoryRunUiPrompt';
import { resolveResumeCodeBase } from '../src/commands/development-tooling/factory-command/uiWiringResumeBase';

const tmpDirs: string[] = [];
afterAll(() => {
	for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
});

const PLAN_SHA = 'a'.repeat(64);
const OTHER_PLAN_SHA = 'b'.repeat(64);
const COMP_REL = 'packages/reports/src/built/pages/HubSamplePage.svelte';

function createSyntheticBuildDir() {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-base-unit-'));
	tmpDirs.push(dir);
	fs.writeFileSync(
		path.join(dir, 'resume-state.json'),
		JSON.stringify({ version: 1, hashes: { planSha256: PLAN_SHA } }),
		'utf8'
	);
	const writeAttempt = (idx: string, content: string) => {
		const dest = path.join(dir, 'rejected', idx, COMP_REL);
		fs.mkdirSync(path.dirname(dest), { recursive: true });
		fs.writeFileSync(dest, content, 'utf8');
		return path.join(dir, 'rejected', idx);
	};
	const a0 = writeAttempt('0', '<main data-case="broken-many">attempt 0</main>');
	const a1 = writeAttempt('1', '<main data-case="clean">attempt 1</main>');
	const a2 = writeAttempt('2', '<main data-case="broken-one">attempt 2</main>');
	return { dir, a0, a1, a2 };
}

function syntheticValidate(bundleJson: string): string[] {
	if (bundleJson.includes('broken-many')) return ['fault 1', 'fault 2', 'fault 3'];
	if (bundleJson.includes('broken-one')) return ['fault 1'];
	return [];
}

describe('build --resume --from code-part --base and auto best rejected (self-contained)', () => {
	it('explicit --base with 0 findings returns exact bundle, hash, and origin without any model call', async () => {
		const { a1 } = createSyntheticBuildDir();
		const resolved = await resolveResumeCodeBase({
			baseDir: a1,
			expectedPlanSha256: PLAN_SHA,
			validate: async (bundleJson) => syntheticValidate(bundleJson)
		});
		expect(resolved).toBeDefined();
		expect(resolved!.origin).toBe('explicit-base');
		expect(resolved!.base).toBe(path.resolve(a1));
		expect(resolved!.initialFindings).toBe(0);
		expect(resolved!.issues).toEqual([]);
		expect(resolved!.codeSha256).toBe(createHash('sha256').update(resolved!.bundleJson).digest('hex'));

		let modelCalls = 0;
		const repaired = await repairUiCode(
			'base prompt',
			async () => {
				modelCalls++;
				throw new Error('Model must not be called when base has 0 findings');
			},
			2,
			6,
			{ output: { 'ui-part-code': resolved!.bundleJson }, issues: resolved!.issues }
		);
		expect(modelCalls).toBe(0);
		expect(repaired.issues).toEqual([]);
	});

	it('refuses --base when planSha256 differs from the current plan', async () => {
		const { a1 } = createSyntheticBuildDir();
		await expect(
			resolveResumeCodeBase({
				baseDir: a1,
				expectedPlanSha256: OTHER_PLAN_SHA,
				validate: async () => []
			})
		).rejects.toThrow(/planSha256 mismatch/);
	});

	it('without --base, automatically selects the rejected attempt with the fewest findings (not the last one)', async () => {
		const { dir, a1 } = createSyntheticBuildDir();
		const resolved = await resolveResumeCodeBase({
			resumeSourceOutDir: dir,
			expectedPlanSha256: PLAN_SHA,
			validate: async (bundleJson) => syntheticValidate(bundleJson)
		});
		expect(resolved).toBeDefined();
		expect(resolved!.origin).toBe('auto-best-rejected');
		expect(resolved!.base).toBe(path.resolve(a1));
		expect(resolved!.initialFindings).toBe(0);
	});

	it('when base has remaining findings, repair starts at Repair 1 with those exact files and findings', async () => {
		const { a2 } = createSyntheticBuildDir();
		const resolved = await resolveResumeCodeBase({
			baseDir: a2,
			expectedPlanSha256: PLAN_SHA,
			validate: async (bundleJson) => syntheticValidate(bundleJson)
		});
		expect(resolved!.initialFindings).toBe(1);

		const promptsSeen: string[] = [];
		const repaired = await repairUiCode(
			'base prompt',
			async (prompt) => {
				promptsSeen.push(prompt);
				return { output: { 'ui-part-code': '{"files":[]}' }, issues: [] };
			},
			2,
			6,
			{ output: { 'ui-part-code': resolved!.bundleJson }, issues: resolved!.issues }
		);
		expect(promptsSeen).toHaveLength(1);
		expect(promptsSeen[0]).toContain('Repair 1.');
		expect(promptsSeen[0]).toContain('fault 1');
		expect(promptsSeen[0]).toContain('broken-one');
		expect(repaired.issues).toEqual([]);
	});
});
