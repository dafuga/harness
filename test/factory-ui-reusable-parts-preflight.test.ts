import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	checkPlanReusesExistingParts,
	deriveReusablePartsRegistry,
	reusablePartsPromptSection
} from '../src/commands/development-tooling/factory-command/uiWiringReusableParts';
import { withTempDir } from './support/temporary';

function writePin(pinsDir: string, name: string, kind: 'component' | 'page', bindings: Array<Record<string, string>>) {
	writeFileSync(
		join(pinsDir, `${name}.input.json`),
		JSON.stringify({
			approvedPlan: {
				kind,
				uiWiring: { target: name, kind, bindings }
			}
		}),
		'utf8'
	);
}

function seedReusablePins(pinsDir: string) {
	mkdirSync(pinsDir, { recursive: true });
	writePin(pinsDir, 'SourceCodeView', 'component', [
		{ component: 'packages/reports/src/built/components/SourceCodeView.svelte', kind: 'field', prop: 'source', factory: 'ui-local', label: 'Read-only source record at pinned commit (ReadSource)' },
		{ component: 'packages/reports/src/built/components/SourceCodeView.svelte', kind: 'field', prop: 'loading', factory: 'ui-local', label: 'Loading flag' }
	]);
	writePin(pinsDir, 'ChangesOverTime', 'component', [
		{ component: 'packages/reports/src/built/components/ChangesOverTime.svelte', kind: 'field', prop: 'entries', factory: 'ui-local', label: 'Part change history entries (ReadPartHistory)' },
		{ component: 'packages/reports/src/built/components/ChangesOverTime.svelte', kind: 'route', prop: 'openDiff', factory: 'route', label: 'View diff' },
		{ component: 'packages/reports/src/built/components/ChangesOverTime.svelte', kind: 'route', prop: 'openScreenshot', factory: 'route', label: 'View screenshot' }
	]);
	writePin(pinsDir, 'LinkedPartList', 'component', [
		{ component: 'packages/reports/src/built/components/LinkedPartList.svelte', kind: 'field', prop: 'items', factory: 'ui-local', label: 'Linked part items' },
		{ component: 'packages/reports/src/built/components/LinkedPartList.svelte', kind: 'route', prop: 'openPage', factory: 'route', label: 'Open linked page', selector: 'ul.lpl-list li a' },
		{ component: 'packages/reports/src/built/components/LinkedPartList.svelte', kind: 'route', prop: 'openComponent', factory: 'route', label: 'Open linked component', selector: 'ul.lpl-list li a' },
		{ component: 'packages/reports/src/built/components/LinkedPartList.svelte', kind: 'route', prop: 'openFactory', factory: 'route', label: 'Open linked factory', selector: 'ul.lpl-list li a' },
		{ component: 'packages/reports/src/built/components/LinkedPartList.svelte', kind: 'route', prop: 'openModule', factory: 'route', label: 'Open linked module', selector: 'ul.lpl-list li a' }
	]);
	writePin(pinsDir, 'ActionButton', 'component', [
		{ component: 'packages/reports/src/built/components/ActionButton.svelte', kind: 'field', prop: 'label', factory: 'ui-local', label: 'Button label' }
	]);
	writePin(pinsDir, 'StatusPill', 'component', [
		{ component: 'packages/reports/src/built/components/StatusPill.svelte', kind: 'field', prop: 'label', factory: 'ui-local', label: 'Short status word' }
	]);
	writePin(pinsDir, 'PageHeading', 'component', [
		{ component: 'packages/reports/src/built/components/PageHeading.svelte', kind: 'field', prop: 'title', factory: 'ui-local', label: 'Page title' }
	]);
}

describe('reusable parts registry, preflight reuse enforcement, and fail-closed empty catalogue', () => {
	it('derives SourceCodeView, ChangesOverTime, LinkedPartList, ActionButton, and StatusPill from self-contained fixture pins', async () => {
		await withTempDir('reusable-registry-', async (dir) => {
			const pinsDir = join(dir, 'pins');
			seedReusablePins(pinsDir);
			const registry = deriveReusablePartsRegistry(dir, { pinsDir });
			const byName = new Map(registry.map((e) => [e.name, e]));
			expect(byName.get('SourceCodeView')?.operations).toContain('ReadSource');
			expect(byName.get('ChangesOverTime')?.operations).toContain('ReadPartHistory');
			expect(byName.get('LinkedPartList')?.routeProps).toEqual(
				expect.arrayContaining(['openComponent', 'openFactory', 'openModule', 'openPage'])
			);
			expect(byName.has('ActionButton')).toBe(true);
			expect(byName.has('StatusPill')).toBe(true);
		});
	});

	it('fails closed when the reusable parts catalogue is empty (e.g. clean checkout without synced pins)', async () => {
		await withTempDir('reusable-empty-', async (dir) => {
			const emptyPins = join(dir, 'empty-pins');
			mkdirSync(emptyPins, { recursive: true });
			const plan = {
				target: 'Vault',
				kind: 'page',
				bindings: [{ component: 'packages/reports/src/built/pages/HubVaultPage.svelte', kind: 'field', prop: 'requests', factory: 'ReadRequests', label: 'Requests' }]
			};
			const issues = checkPlanReusesExistingParts(dir, plan, undefined, undefined, { pinsDir: emptyPins });
			expect(issues.length).toBe(1);
			expect(issues[0]).toMatch(/Reusable parts catalogue is empty/i);
		});
	});

	it('fails old ProjectModuleDetail and ProjectPageDetail plans when they inline SourceCodeView, ChangesOverTime, or LinkedPartList', async () => {
		await withTempDir('reusable-detail-', async (dir) => {
			const pinsDir = join(dir, 'pins');
			seedReusablePins(pinsDir);

			const oldModuleDetail = {
				target: 'ProjectModuleDetail',
				kind: 'page',
				bindings: [
					{ component: 'packages/reports/src/built/components/PageHeading.svelte', kind: 'field', prop: 'title', factory: 'ReadPartDetail', label: 'Module title' },
					{ component: 'src/pages/ProjectModuleDetail.svelte', kind: 'field', prop: 'part', factory: 'ReadPartDetail', label: 'Module detail' },
					{ component: 'src/pages/ProjectModuleDetail.svelte', kind: 'field', prop: 'source', factory: 'ReadSource', label: 'Read-only module source (ReadSource)' },
					{ component: 'src/pages/ProjectModuleDetail.svelte', kind: 'field', prop: 'history', factory: 'ReadPartHistory', label: 'Changes over time (ReadPartHistory)' },
					{ component: 'src/pages/ProjectModuleDetail.svelte', kind: 'route', prop: 'openComponent', factory: 'route', label: 'Open component', selector: 'section li a' },
					{ component: 'src/pages/ProjectModuleDetail.svelte', kind: 'route', prop: 'openFactory', factory: 'route', label: 'Open factory', selector: 'section li a' }
				]
			};
			const modIssues = checkPlanReusesExistingParts(dir, oldModuleDetail, undefined, undefined, { pinsDir });
			expect(modIssues.some((i) => /is SourceCodeView; use it as a locked sub-part/.test(i))).toBe(true);
			expect(modIssues.some((i) => /is ChangesOverTime; use it as a locked sub-part/.test(i))).toBe(true);
			expect(modIssues.some((i) => /is LinkedPartList; use it as a locked sub-part/.test(i))).toBe(true);

			// Explicit reuseExceptions with reasons exempt those parts.
			const exempted = checkPlanReusesExistingParts(
				dir,
				{
					...oldModuleDetail,
					reuseExceptions: {
						SourceCodeView: 'Custom diff view',
						ChangesOverTime: 'Custom timeline',
						LinkedPartList: 'Custom graph'
					}
				},
				undefined,
				undefined,
				{ pinsDir }
			);
			expect(exempted).toEqual([]);

			const oldPageDetail = {
				target: 'ProjectPageDetail',
				kind: 'page',
				bindings: [
					{ component: 'packages/reports/src/built/components/PageHeading.svelte', kind: 'field', prop: 'title', factory: 'ReadPartDetail', label: 'Page title' },
					{ component: 'src/pages/ProjectPageDetail.svelte', kind: 'field', prop: 'part', factory: 'ReadPartDetail', label: 'Page detail' },
					{ component: 'src/pages/ProjectPageDetail.svelte', kind: 'field', prop: 'history', factory: 'ReadPartHistory', label: 'Changes over time (ReadPartHistory)' },
					{ component: 'src/pages/ProjectPageDetail.svelte', kind: 'route', prop: 'openComponent', factory: 'route', label: 'Open component', selector: 'section li a' },
					{ component: 'src/pages/ProjectPageDetail.svelte', kind: 'route', prop: 'openFactory', factory: 'route', label: 'Open factory', selector: 'section li a' }
				]
			};
			const pageIssues = checkPlanReusesExistingParts(dir, oldPageDetail, undefined, undefined, { pinsDir });
			expect(pageIssues.some((i) => /is ChangesOverTime; use it as a locked sub-part/.test(i))).toBe(true);
			expect(pageIssues.some((i) => /is LinkedPartList; use it as a locked sub-part/.test(i))).toBe(true);
		});
	});

	it('raises 0 false alarms on Vault, NeedsYouAnswer, SourceCodeView, and ProjectParts overview cards, and renders prompt section', async () => {
		await withTempDir('reusable-clean-', async (dir) => {
			const pinsDir = join(dir, 'pins');
			seedReusablePins(pinsDir);

			const vault = {
				target: 'Vault',
				kind: 'page',
				bindings: [
					{ component: 'packages/reports/src/built/components/PageHeading.svelte', kind: 'field', prop: 'title', factory: 'ReadRequests', label: 'Vault' },
					{ component: 'packages/reports/src/built/pages/HubVaultPage.svelte', kind: 'field', prop: 'requests', factory: 'ReadRequests', label: 'Requests' }
				]
			};
			const needsYouAnswer = {
				target: 'NeedsYouAnswer',
				kind: 'page',
				bindings: [
					{ component: 'packages/reports/src/built/components/PageHeading.svelte', kind: 'field', prop: 'title', factory: 'ReadOpenAsks', label: 'Question' },
					{ component: 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte', kind: 'field', prop: 'ask', factory: 'ReadOpenAsks', label: 'Open ask' }
				]
			};
			const sourceCodeView = {
				target: 'SourceCodeView',
				kind: 'component',
				bindings: [
					{ component: 'packages/reports/src/built/components/SourceCodeView.svelte', kind: 'field', prop: 'source', factory: 'ReadSource', label: 'Read-only source (ReadSource)' }
				]
			};
			const projectPartsOverview = {
				target: 'ProjectParts',
				kind: 'page',
				bindings: [
					{ component: 'src/pages/ProjectParts.svelte', kind: 'field', prop: 'overview', factory: 'ReadPartsOverview', label: 'Parts overview' },
					{ component: 'src/pages/ProjectParts.svelte', kind: 'route', prop: 'openComponent', factory: 'route', label: 'Open component', selector: 'a.ex-part-card' },
					{ component: 'src/pages/ProjectParts.svelte', kind: 'route', prop: 'openFactory', factory: 'route', label: 'Open factory', selector: 'a.ex-part-card' }
				]
			};

			expect(checkPlanReusesExistingParts(dir, vault, undefined, undefined, { pinsDir })).toEqual([]);
			expect(checkPlanReusesExistingParts(dir, needsYouAnswer, undefined, undefined, { pinsDir })).toEqual([]);
			expect(checkPlanReusesExistingParts(dir, sourceCodeView, undefined, undefined, { pinsDir })).toEqual([]);
			expect(checkPlanReusesExistingParts(dir, projectPartsOverview, undefined, undefined, { pinsDir })).toEqual([]);

			const section = reusablePartsPromptSection(dir, { pinsDir });
			expect(section).toContain('Available reusable parts');
			expect(section).toContain('SourceCodeView');
			expect(section).toContain('ChangesOverTime');
			expect(section).toContain('LinkedPartList');
		});
	});
});
