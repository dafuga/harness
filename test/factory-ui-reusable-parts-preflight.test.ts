import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	checkPlanReusesExistingParts,
	deriveReusablePartsRegistry,
	reusablePartsPromptSection
} from '../src/commands/development-tooling/factory-command/uiWiringReusableParts';
import { instruction } from '../src/commands/development-tooling/factory-command/uiWiringRunPrompts';

const ROOT = process.cwd();
const PINS_DIR = join(ROOT, 'output/ember/opus/pins');

function loadPinWiring(name: string) {
	const pin = JSON.parse(readFileSync(join(PINS_DIR, `${name}.input.json`), 'utf8'));
	return pin.approvedPlan?.uiWiring ?? pin.uiWiring;
}

describe('reusable parts registry, preflight reuse enforcement, and planning prompt', () => {
	it('derives SourceCodeView, ChangesOverTime, LinkedPartList, ActionButton, and StatusPill directly from pinned plans', () => {
		const registry = deriveReusablePartsRegistry(ROOT);
		const byName = new Map(registry.map((e) => [e.name, e]));
		expect(byName.get('SourceCodeView')?.operations).toContain('ReadSource');
		expect(byName.get('ChangesOverTime')?.operations).toContain('ReadPartHistory');
		expect(byName.get('LinkedPartList')?.routeProps).toEqual(
			expect.arrayContaining(['openComponent', 'openFactory', 'openModule', 'openPage'])
		);
		expect(byName.has('ActionButton')).toBe(true);
		expect(byName.has('StatusPill')).toBe(true);
	});

	it('fails old ProjectModuleDetail and ProjectPageDetail plans when they inline SourceCodeView, ChangesOverTime, or LinkedPartList', () => {
		// Reconstruct old ProjectModuleDetail (only PageHeading as sub-part; page owns source, history, and link routes).
		const modPlan = loadPinWiring('ProjectModuleDetail');
		const oldModBindings = modPlan.bindings
			.filter((b: { component: string }) => !/SourceCodeView|ChangesOverTime|LinkedPartList/.test(b.component))
			.concat([
				{ component: 'src/pages/ProjectModuleDetail.svelte', kind: 'route', prop: 'openComponent', factory: 'route', label: 'Open component' },
				{ component: 'src/pages/ProjectModuleDetail.svelte', kind: 'route', prop: 'openFactory', factory: 'route', label: 'Open factory' }
			]);
		const oldModIssues = checkPlanReusesExistingParts(ROOT, { ...modPlan, bindings: oldModBindings });
		expect(oldModIssues.some((i) => /is SourceCodeView; use it as a locked sub-part/.test(i))).toBe(true);
		expect(oldModIssues.some((i) => /is ChangesOverTime; use it as a locked sub-part/.test(i))).toBe(true);
		expect(oldModIssues.some((i) => /is LinkedPartList; use it as a locked sub-part/.test(i))).toBe(true);

		// Explicit reuseExceptions with a reason exempts those parts.
		const exempted = checkPlanReusesExistingParts(ROOT, {
			...modPlan,
			bindings: oldModBindings,
			reuseExceptions: {
				SourceCodeView: 'Custom diff view',
				ChangesOverTime: 'Custom timeline',
				LinkedPartList: 'Custom graph'
			}
		});
		expect(exempted).toEqual([]);

		// Reconstruct old ProjectPageDetail (only PageHeading + ExplorerCaptureGallery; page owns history and link routes).
		const pagePlan = loadPinWiring('ProjectPageDetail');
		const oldPageBindings = pagePlan.bindings
			.filter((b: { component: string }) => !/ChangesOverTime|LinkedPartList/.test(b.component))
			.concat([
				{ component: 'src/pages/ProjectPageDetail.svelte', kind: 'route', prop: 'openComponent', factory: 'route', label: 'Open component' },
				{ component: 'src/pages/ProjectPageDetail.svelte', kind: 'route', prop: 'openFactory', factory: 'route', label: 'Open factory' }
			]);
		const oldPageIssues = checkPlanReusesExistingParts(ROOT, { ...pagePlan, bindings: oldPageBindings });
		expect(oldPageIssues.some((i) => /is ChangesOverTime; use it as a locked sub-part/.test(i))).toBe(true);
		expect(oldPageIssues.some((i) => /is LinkedPartList; use it as a locked sub-part/.test(i))).toBe(true);
	});

	it('raises 0 false alarms on Vault, NeedsYouAnswer, SourceCodeView, and all accepted parts in accepted/v13.txt', () => {
		expect(checkPlanReusesExistingParts(ROOT, loadPinWiring('Vault'))).toEqual([]);
		expect(checkPlanReusesExistingParts(ROOT, loadPinWiring('NeedsYouAnswer'))).toEqual([]);
		expect(checkPlanReusesExistingParts(ROOT, loadPinWiring('SourceCodeView'))).toEqual([]);

		const acceptedLines = readFileSync(join(ROOT, 'output/ember/opus/accepted/v13.txt'), 'utf8')
			.split(/\r?\n/)
			.map((l) => l.trim())
			.filter(Boolean);
		const falseAlarms: string[] = [];
		for (const line of acceptedLines) {
			const pageName = line.split(/\s+/)[0];
			const pinPath = join(PINS_DIR, `${pageName}.input.json`);
			if (!existsSync(pinPath)) continue;
			const issues = checkPlanReusesExistingParts(ROOT, loadPinWiring(pageName));
			for (const issue of issues) falseAlarms.push(`${pageName}: ${issue}`);
		}
		expect(falseAlarms).toEqual([]);
	});

	it('includes the derived reusable parts catalog in the planning prompt', () => {
		const section = reusablePartsPromptSection(ROOT);
		expect(section).toContain('Available reusable parts');
		expect(section).toContain('SourceCodeView');
		expect(section).toContain('ChangesOverTime');
		expect(section).toContain('LinkedPartList');

		const fullPrompt = instruction(ROOT, { name: 'DemoDetail', kind: 'page' }, []);
		expect(fullPrompt).toContain('Available reusable parts');
		expect(fullPrompt).toContain('SourceCodeView');
	});
});
