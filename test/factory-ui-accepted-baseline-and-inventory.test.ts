import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	buildJudgeVisionPromptSection,
	collectJudgeImagesFromFacts
} from '../src/commands/development-tooling/factory-command/factoryRunUiJudgeImages';
import {
	findAcceptedReferenceImages,
	formatAcceptedBaselinePrompt,
	resolveAcceptedTargetBaseline
} from '../src/commands/development-tooling/factory-command/uiWiringAcceptedBaseline';
import { checkInventoryVisibilityAcrossViewports } from '../src/commands/development-tooling/factory-command/uiWiringInventoryVisibility';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';

const ROOT = process.cwd();
const SHELL_PATH = 'packages/reports/src/built/components/HubPagesShell.svelte';
const REJECTED_2_PATH = join(
	ROOT,
	'output/ember/opus/builds/105900/HubPagesShell/resume-110901/rejected/2',
	SHELL_PATH
);

function loadShellPlan() {
	const pin = JSON.parse(readFileSync(join(ROOT, 'output/ember/opus/pins/HubPagesShell.input.json'), 'utf8'));
	return pin.approvedPlan?.uiWiring ?? pin.uiWiring;
}

describe('accepted version CHANGE baseline, eye-review reference images, and inventory visibility check', () => {
	it('loads accepted HubPagesShell Svelte + CSS as a CHANGE starting point for code-part', () => {
		const baseline = resolveAcceptedTargetBaseline(ROOT, SHELL_PATH);
		expect(baseline).toBeDefined();
		expect(baseline!.svelte).toContain('HubPagesShellProps');
		expect(baseline!.cssFiles.map((c) => c.path)).toContain(
			'packages/reports/src/built/components/HubPagesShell.css'
		);
		expect(baseline!.cssFiles.map((c) => c.path)).toContain(
			'packages/reports/src/built/components/HubPagesShell.layout.css'
		);

		const prompt = formatAcceptedBaselinePrompt([baseline!]);
		expect(prompt).toContain('CHANGE TO ACCEPTED VERSION');
		expect(prompt).toContain('Keep the look, layout structure');
		expect(prompt).toContain('Only the PROPS follow the new plan');
	});

	it('attaches accepted reference images (desktop, tablet, phone) to eye review with comparison rule', () => {
		const refs = findAcceptedReferenceImages(ROOT, 'HubPagesShell');
		expect(refs.map((r) => r.viewport)).toEqual(['desktop', 'tablet', 'phone']);
		expect(refs.every((r) => r.path.includes('output/show/013332/HubPagesShell/'))).toBe(true);

		const collected = collectJudgeImagesFromFacts(
			{
				'part-tester-results': [
					{
						part: 'HubPagesShell',
						screenshots: [
							{ viewport: 'desktop', state: 'populated', path: refs[0].path }
						]
					}
				]
			},
			ROOT
		);
		const refImages = collected.images.filter((i) => i.kind === 'reference');
		expect(refImages.map((i) => i.viewport)).toEqual(['tablet', 'phone']); // desktop path deduplicated against shot
		// When candidate shots are distinct paths, all 3 reference images are attached.
		const collectedAll = collectJudgeImagesFromFacts(
			{ 'part-tester-results': [{ part: 'HubPagesShell', screenshots: [] }] },
			ROOT
		);
		expect(collectedAll.images.filter((i) => i.kind === 'reference').map((i) => i.viewport)).toEqual([
			'desktop',
			'tablet',
			'phone'
		]);

		const visionPrompt = buildJudgeVisionPromptSection(collectedAll.images, []);
		expect(visionPrompt).toContain('ACCEPTED VERSION REFERENCE COMPARISON');
		expect(visionPrompt).toContain('Missing areas, moved main controls');
	});

	it('fails rejected/2 of resume-110901 because Work/Personal and logo are hidden at 390px', () => {
		const plan = loadShellPlan();
		const rejected2 = readFileSync(REJECTED_2_PATH, 'utf8');
		const issues = checkInventoryVisibilityAcrossViewports(SHELL_PATH, rejected2, plan.inventory);
		expect(issues.some((i) => /Work scope.*hidden at phone \(390px\)/i.test(i))).toBe(true);
		expect(issues.some((i) => /Personal scope.*hidden at phone \(390px\)/i.test(i))).toBe(true);
		expect(issues.some((i) => /Harness logo.*hidden at phone \(390px\)/i.test(i))).toBe(true);

		// Also enforced through verifyUi (code-part hard check).
		const verifyIssues = verifyUi(plan, JSON.stringify({ files: [{ path: SHELL_PATH, content: rejected2 }] }));
		expect(verifyIssues.some((i) => /Work scope.*hidden at phone \(390px\)/i.test(i))).toBe(true);
	});

	it('passes accepted v12.1 HubPagesShell + CSS (Work/Personal and logo stay visible at all 3 sizes; More is phone-only)', () => {
		const plan = loadShellPlan();
		const baseline = resolveAcceptedTargetBaseline(ROOT, SHELL_PATH)!;
		const css = baseline.cssFiles.map((c) => c.content).join('\n');
		const issues = checkInventoryVisibilityAcrossViewports(SHELL_PATH, baseline.svelte, plan.inventory, css);
		expect(issues).toEqual([]);
	});
});
