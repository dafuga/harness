import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { approvedCatalogComponents } from '../src/commands/development-tooling/factory-command/uiWiringComposition';
import { adoptAcceptedPartsInPlan } from '../src/commands/development-tooling/factory-command/uiWiringPlanAdoptParts';
import { normalizeUnknownHubTokens, uiColorTokenIssues } from '../src/commands/development-tooling/factory-command/uiColorTokenCheck';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';

const tempDirs: string[] = [];
afterEach(() => {
	while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

function makeTempDir(): string {
	const dir = mkdtempSync(join(tmpdir(), 'adopt-parts-'));
	tempDirs.push(dir);
	return dir;
}

const COMP_ROOT = 'packages/reports/src/built/components/';

function writePin(pinsDir: string, name: string, props: Array<{ kind: 'field' | 'action'; prop: string; selector: string }>) {
	const component = `${COMP_ROOT}${name}.svelte`;
	const pin = {
		approvedPlan: {
			schemaVersion: 1,
			name,
			kind: 'component',
			parts: [name],
			uiWiring: {
				version: 1,
				target: name,
				kind: 'component',
				bindings: props.map((p) => ({
					kind: p.kind,
					selector: p.selector,
					label: p.prop,
					component,
					prop: p.prop,
					factory: 'ui-local',
					step: `${name.toLowerCase()}-${p.prop}`,
					port: p.prop,
					apiRequest: 'local only'
				})),
				states: [],
				issues: []
			}
		}
	};
	writeFileSync(join(pinsDir, `${name}.input.json`), JSON.stringify(pin, null, 2));
}

describe('adoptAcceptedPartsInPlan + HubScheduledPage locked parts', () => {
	it('includes ActionButton, InlineNotice and StatusPill in HubScheduledPage approved catalog', () => {
		const names = approvedCatalogComponents('HubScheduledPage').map((c) => c.name);
		expect(names).toEqual(
			expect.arrayContaining(['PageHeading', 'ScheduledCalendar', 'ScheduledCard', 'ActionButton', 'InlineNotice', 'StatusPill'])
		);
	});

	it('deterministically adds accepted parts and exact bindings while preserving states and calendar controls', () => {
		const dir = makeTempDir();
		const pinsDir = join(dir, 'pins');
		mkdirSync(pinsDir, { recursive: true });
		const acceptedList = join(dir, 'v13.txt');
		writeFileSync(
			acceptedList,
			[
				'ActionButton 140700/ActionButton/resume-141610 ff5db47611',
				'StatusPill 112500/StatusPill 74f29b2880',
				'InlineNotice 143500/InlineNotice/resume-151807 88d6342ce9'
			].join('\n') + '\n'
		);
		writePin(pinsDir, 'ActionButton', [
			{ kind: 'field', prop: 'label', selector: 'button.ab-btn' },
			{ kind: 'action', prop: 'onClick', selector: 'button.ab-btn' }
		]);
		writePin(pinsDir, 'InlineNotice', [
			{ kind: 'field', prop: 'message', selector: 'div.in-notice' },
			{ kind: 'field', prop: 'tone', selector: 'div.in-notice[data-tone]' }
		]);
		writePin(pinsDir, 'StatusPill', [
			{ kind: 'field', prop: 'label', selector: 'span.sp-pill' },
			{ kind: 'field', prop: 'tone', selector: 'span.sp-pill[data-tone]' }
		]);

		const planPath = join(dir, 'plan.json');
		const outPath = join(dir, 'out/plan.json');
		writeFileSync(
			planPath,
			JSON.stringify(
				{
					schemaVersion: 1,
					name: 'HubScheduledPage',
					kind: 'page',
					parts: ['HubScheduledPage', 'ScheduledCalendar', 'ScheduledCard', 'PageHeading'],
					sections: [
						{
							id: 'HubScheduledPage',
							path: 'packages/reports/src/built/pages/HubScheduledPage.svelte',
							componentName: 'HubScheduledPage',
							sharedDependencies: ['ScheduledCalendar', 'ScheduledCard', 'PageHeading']
						}
					],
					shared: [],
					uiWiring: {
						version: 1,
						target: 'HubScheduledPage',
						kind: 'page',
						inventory: [
							{ kind: 'action', selector: 'button#pg-view-week', label: 'Week' },
							{ kind: 'action', selector: 'button#pg-retry', label: 'Try again' }
						],
						bindings: [
							{
								kind: 'field',
								selector: 'section.cal-board',
								label: 'Scheduled',
								component: 'packages/reports/src/built/pages/HubScheduledPage.svelte',
								prop: 'scheduled',
								factory: 'ReadScheduled',
								step: 'read-scheduled',
								port: 'runs',
								apiRequest: 'GET /api/scheduled'
							}
						],
						components: [],
						states: [{ name: 'populated', when: 'Loaded', shows: 'Week view' }],
						issues: []
					}
				},
				null,
				2
			)
		);

		const res = adoptAcceptedPartsInPlan({
			root: dir,
			planPath,
			parts: ['ActionButton', 'InlineNotice', 'StatusPill'],
			outPath,
			acceptedListPath: acceptedList,
			pinsDir
		});

		expect(res.beforeSha256).not.toBe(res.afterSha256);
		expect(res.preservedStates).toBe(1);
		expect(res.preservedInventory).toBe(2);
		expect(res.adopted.map((a) => a.name)).toEqual(['ActionButton', 'InlineNotice', 'StatusPill']);
		expect(res.diffText).toContain('ActionButton [140700/ActionButton/resume-141610 @ ff5db47611]');
		expect(res.diffText).toContain('StatusPill [112500/StatusPill @ 74f29b2880]');
		expect(res.diffText).toContain('InlineNotice [143500/InlineNotice/resume-151807 @ 88d6342ce9]');

		const written = JSON.parse(readFileSync(outPath, 'utf8'));
		expect(written.parts).toEqual(expect.arrayContaining(['ActionButton', 'InlineNotice', 'StatusPill']));
		expect(written.sections[0].sharedDependencies).toEqual(
			expect.arrayContaining(['ActionButton', 'InlineNotice', 'StatusPill'])
		);
		expect(written.uiWiring.states).toHaveLength(1);
		expect(written.uiWiring.inventory).toHaveLength(2);
		expect(written.uiWiring.bindings.some((b: { component: string; prop: string }) => b.component.endsWith('/StatusPill.svelte') && b.prop === 'label')).toBe(true);
	});

	it('refuses a part that is not in the accepted list', () => {
		const dir = makeTempDir();
		const acceptedList = join(dir, 'v13.txt');
		writeFileSync(acceptedList, 'ActionButton 140700/ActionButton/resume-141610 ff5db47611\n');
		const planPath = join(dir, 'plan.json');
		writeFileSync(planPath, JSON.stringify({ name: 'HubScheduledPage', uiWiring: { target: 'HubScheduledPage', bindings: [] } }));
		expect(() =>
			adoptAcceptedPartsInPlan({
				root: dir,
				planPath,
				parts: ['UnknownPill'],
				acceptedListPath: acceptedList,
				pinsDir: dir
			})
		).toThrow(/not listed in accepted list/);
	});

	it('skips byte-for-byte unchanged locked StatusPill in color token and verifyUi checks without mutating it', () => {
		const statusPillPath = `${COMP_ROOT}StatusPill.svelte`;
		const acceptedStatusPill = [
			'<script lang="ts">',
			"import type { StatusPillProps } from './StatusPill.types';",
			'let { label, tone }: StatusPillProps = $props();',
			'</script>',
			'{#if label}<span class="sp-pill" data-part="StatusPill" data-field="label" data-tone={tone}>{label}<span data-field="tone" hidden>{tone}</span></span>{/if}',
			'<style>.sp-pill[data-tone="info"]{background:var(--hx-color-info-soft,#eaf3fc);color:var(--hx-color-info,#1b5a99);}</style>'
		].join('\n');
		const bundleJson = JSON.stringify({ files: [{ path: statusPillPath, content: acceptedStatusPill }] });
		const lockedPaths = new Set([statusPillPath]);
		const lockedMap = new Map([[statusPillPath, acceptedStatusPill]]);

		expect(uiColorTokenIssues(process.cwd(), bundleJson, lockedPaths)).toEqual([]);
		const norm = normalizeUnknownHubTokens(process.cwd(), bundleJson, lockedPaths);
		expect(norm.normalizations).toEqual([]);
		expect(norm.normalizedJson).toBe(bundleJson);

		const plan = {
			version: 1 as const,
			target: 'StatusPill',
			kind: 'component' as const,
			inventory: [],
			bindings: [
				{ kind: 'field' as const, selector: 'span.sp-pill', label: 'Label', component: statusPillPath, prop: 'label', factory: 'ui-local', step: 'l', port: 'label', apiRequest: 'local only' },
				{ kind: 'field' as const, selector: 'span.sp-pill[data-tone]', label: 'Tone', component: statusPillPath, prop: 'tone', factory: 'ui-local', step: 't', port: 'tone', apiRequest: 'local only' }
			],
			states: [],
			issues: []
		};
		expect(verifyUi(plan, bundleJson, undefined, undefined, undefined, lockedMap)).toEqual([]);

		// Tampering with locked StatusPill content still triggers checks.
		const tamperedJson = JSON.stringify({
			files: [{ path: statusPillPath, content: acceptedStatusPill + '\n<!-- tampered -->' }]
		});
		const tamperedIssues = verifyUi(plan, tamperedJson, undefined, undefined, undefined, lockedMap);
		expect(tamperedIssues.some((i) => i.includes('hidden'))).toBe(true);
	});
});
