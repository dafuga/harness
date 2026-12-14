import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { classifyVisualRepairFailure } from '../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop';
import { uiProps } from '../src/commands/development-tooling/factory-command/factoryUiProps';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';

const ROOT = join(import.meta.dirname, '..');

describe('ProjectPageDetail 024911 prop contract guard in code-part and repair classification', () => {
	it('names file, prop, and type on Record<string, any> and refuses it in code-part before remote render', () => {
		const receiptPath = join(ROOT, 'output/ember/opus/builds/024911/ProjectPageDetail/run-receipt.json');
		const wiringPath = join(ROOT, 'output/ember/opus/builds/024911/ProjectPageDetail/ui-wiring.json');
		if (!existsSync(receiptPath) || !existsSync(wiringPath)) return;

		const r = JSON.parse(readFileSync(receiptPath, 'utf8'));
		const act = (r.actions ?? []).find((a: any) => a.stepId === 'run-module-unit-tests' && a.request?.part);
		const files = JSON.parse(act.request.part).files as Array<{ path: string; content: string }>;
		const pageFile = files.find((f) => f.path.endsWith('ProjectPageDetail.svelte'))!;

		// 1. Same prop contract reader used by renderer names file, prop, type, and .types import
		expect(() => uiProps(pageFile.content, false, undefined, pageFile.path)).toThrow(
			/ProjectPageDetail\.svelte.*prop "part".*Record<string, any>.*ProjectPageDetailProps/
		);

		// 2. verifyUi catches it locally in code-part before remote render
		const plan = { ...JSON.parse(readFileSync(wiringPath, 'utf8')), issues: [] };
		const reused = new Set<string>((r.reusedComponents ?? []).map((c: any) => c.path));
		const issues = verifyUi(plan, act.request.part, undefined, undefined, reused);
		expect(
			issues.some(
				(i) =>
					i.includes('ProjectPageDetail.svelte') &&
					i.includes('prop "part"') &&
					i.includes('Record<string, any>') &&
					i.includes('ProjectPageDetailProps')
			)
		).toBe(true);

		// 3. Record<string, unknown> is also refused on data props
		const unknownBundle = JSON.stringify({
			files: files.map((f) =>
				f.path === pageFile.path ? { ...f, content: f.content.replace('Record<string, any>', 'Record<string, unknown>') } : f
			)
		});
		const unknownIssues = verifyUi(plan, unknownBundle, undefined, undefined, reused);
		expect(
			unknownIssues.some((i) => i.includes('prop "part"') && i.includes('Record<string, unknown>'))
		).toBe(true);
	});

	it('classifies deterministic render prop-contract failures as visual-repair instead of transport-retry', () => {
		const err =
			'PART_REVIEW_FAILED: UI part verification failed [stage=remote-runner]: stderr=UI part remote failed [stage=render]: Unsupported or ambiguous Svelte prop contract: src/pages/ProjectPageDetail.svelte prop "part": Record<string, any> | null is not allowed';
		const classified = classifyVisualRepairFailure(err);
		expect(classified.kind).toBe('visual-repair');
		expect(classified.findings).toContain('prop "part"');
	});
});
