import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { repairUiCode } from '../src/commands/development-tooling/factory-command/factoryRunUiPrompt';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import { sourceBindings } from '../src/commands/development-tooling/factory-command/uiWiringSourceBindings';
import { canonicalComponentPath } from '../src/commands/development-tooling/factory-command/uiWiringComposition';
import { planNeedsLocalUiState } from '../src/commands/development-tooling/factory-command/uiWiringSourceScript';
import type { UiWiringPlan } from '../src/commands/development-tooling/factory-command/uiWiringSource.types';

const REPO_ROOT = process.cwd();
const PINS_DIR = path.join(REPO_ROOT, 'output/ember/opus/pins');
const REJECTED_BASE = path.join(REPO_ROOT, 'output/ember/opus/builds/103505/Scheduled/rejected');
const SCHEDULED_REUSED = new Set(['packages/reports/src/built/components/PageHeading.svelte']);
const HAS_SCHEDULED_FIXTURES = fs.existsSync(path.join(PINS_DIR, 'Scheduled.input.json')) && fs.existsSync(path.join(REJECTED_BASE, '5'));
const HAS_PINS_DIR = fs.existsSync(PINS_DIR);

function loadRejectedBundle(attempt: string): Array<{ path: string; content: string }> {
	const dir = path.join(REJECTED_BASE, attempt);
	const files: Array<{ path: string; content: string }> = [];
	const walk = (cur: string, rel: string) => {
		for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
			const full = path.join(cur, entry.name);
			const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
			if (entry.isDirectory()) walk(full, nextRel);
			else files.push({ path: nextRel, content: fs.readFileSync(full, 'utf8') });
		}
	};
	walk(dir, '');
	return files;
}

function loadScheduledPlan(): UiWiringPlan {
	const pin = JSON.parse(fs.readFileSync(path.join(PINS_DIR, 'Scheduled.input.json'), 'utf8'));
	return pin.approvedPlan.uiWiring as UiWiringPlan;
}

describe('Scheduled 103505 Rule A vs Rule B child action forwarding', () => {
	it.skipIf(!HAS_SCHEDULED_FIXTURES)('accepts rejected/5 with 0 findings while rejected/4 still triggers Rule A', () => {
		const plan = loadScheduledPlan();
		const r5 = verifyUi(plan, JSON.stringify({ files: loadRejectedBundle('5') }), undefined, undefined, SCHEDULED_REUSED);
		expect(r5).toEqual([]);

		const r4 = verifyUi(plan, JSON.stringify({ files: loadRejectedBundle('4') }), undefined, undefined, SCHEDULED_REUSED);
		expect(r4.some((i) => i.includes('Page renders <ScheduledCalendar> with planned action "selectRun"'))).toBe(true);
		expect(r4.some((i) => i.includes('Page renders <ScheduledCard> with planned action "openChat"'))).toBe(true);
	});

	it.skipIf(!HAS_SCHEDULED_FIXTURES)('still refuses an invented prop or a child action prop not passed to its owning child', () => {
		const plan = loadScheduledPlan();
		const inventedFiles = loadRejectedBundle('5').map((f) =>
			f.path.endsWith('/HubScheduledPage.svelte')
				? { ...f, content: f.content.replace('openChat = () => {}', 'openChat = () => {}, inventedExtra = () => {}') }
				: f
		);
		const inventedIssues = verifyUi(plan, JSON.stringify({ files: inventedFiles }), undefined, undefined, SCHEDULED_REUSED);
		expect(inventedIssues.some((i) => i.includes('Unmapped prop inventedExtra'))).toBe(true);

		const unpassedFiles = loadRejectedBundle('5').map((f) =>
			f.path.endsWith('/HubScheduledPage.svelte')
				? { ...f, content: f.content.replace('selectRun={handleSelectRun}', '') }
				: f
		);
		const unpassedIssues = verifyUi(plan, JSON.stringify({ files: unpassedFiles }), undefined, undefined, SCHEDULED_REUSED);
		expect(unpassedIssues.some((i) => i.includes('Unmapped prop selectRun'))).toBe(true);

		const wrongChildFiles = loadRejectedBundle('5').map((f) =>
			f.path.endsWith('/HubScheduledPage.svelte')
				? {
						...f,
						content: f.content
							.replace('selectRun={handleSelectRun}', '')
							.replace('<ScheduledCard run={selectedRun} openChat={handleOpenChat}', '<ScheduledCard run={selectedRun} openChat={handleOpenChat} selectRun={handleSelectRun}')
					}
				: f
		);
		const wrongChildIssues = verifyUi(plan, JSON.stringify({ files: wrongChildFiles }), undefined, undefined, SCHEDULED_REUSED);
		expect(wrongChildIssues.some((i) => i.includes('Unmapped prop selectRun'))).toBe(true);
	});

	it.skipIf(!HAS_PINS_DIR)('every pinned plan with child actions allows a page following Rule A without hitting Rule B', () => {
		const pinFiles = fs.readdirSync(PINS_DIR).filter((f) => f.endsWith('.input.json')).sort();
		let checkedPlans = 0;

		for (const file of pinFiles) {
			const pin = JSON.parse(fs.readFileSync(path.join(PINS_DIR, file), 'utf8'));
			const plan = pin?.approvedPlan?.uiWiring as UiWiringPlan | undefined;
			if (!plan?.bindings?.length) continue;
			const pagePath = (plan.components ?? []).find((c) => c.component.includes('/pages/'))?.component
				?? plan.bindings.find((b) => b.component.includes('/pages/'))?.component;
			if (!pagePath) continue;

			const childActions = new Map<string, Set<string>>();
			for (const b of plan.bindings) {
				if (b.kind !== 'action' || b.component === pagePath) continue;
				if (b.factory === 'ui-local' && /^(?:toggle|expand|collapse)/i.test(b.prop)) continue;
				const childCanon = canonicalComponentPath(b.component);
				const set = childActions.get(childCanon) ?? new Set<string>();
				set.add(b.prop);
				childActions.set(childCanon, set);
			}
			if (childActions.size === 0) continue;
			checkedPlans++;

			const allowLocal = planNeedsLocalUiState(plan, pagePath);
			const imports: string[] = [];
			const declaredActions: string[] = [];
			const handlers: string[] = [];
			const tags: string[] = [];
			for (const [childPath, actions] of childActions) {
				const compName = path.basename(childPath, '.svelte');
				const rel = path.relative(path.dirname(pagePath), childPath).replace(/\\/g, '/');
				const importSpec = rel.startsWith('.') ? rel : `./${rel}`;
				imports.push(`import ${compName} from '${importSpec}';`);
				const attrs: string[] = [];
				for (const act of actions) {
					declaredActions.push(`${act} = () => {}`);
					if (allowLocal) {
						handlers.push(`function wrap_${act}(v: unknown) { ${act}(v); }`);
						attrs.push(`${act}={wrap_${act}}`);
					} else {
						attrs.push(`${act}={${act}}`);
					}
				}
				tags.push(`<${compName} ${attrs.join(' ')} />`);
			}

			const pageSource = [
				'<script lang="ts">',
				...imports,
				`let { ${declaredActions.join(', ')} }: Record<string, any> = $props();`,
				...handlers,
				'</script>',
				`<main>${tags.join('')}</main>`
			].join('\n');

			const issues = sourceBindings(pageSource, new Set<string>(), new Map<string, string[]>(), {
				path: pagePath,
				plan
			});
			for (const actions of childActions.values()) {
				for (const act of actions) {
					const conflictIssues = issues.filter(
						(i) => i.includes(`Unmapped prop ${act}`) || i.includes(`with planned action "${act}"`)
					);
					expect(conflictIssues, `${file} (${pagePath}) action ${act}`).toEqual([]);
				}
			}
		}

		expect(checkedPlans).toBeGreaterThan(0);
	});
});

describe('repairUiCode alternating rule conflict circuit breaker', () => {
	it('stops after the 3rd attempt on alternating A, B, A findings with status "rule conflict" and both sets', async () => {
		const setA = ['HubScheduledPage.svelte — Page renders <ScheduledCalendar> with planned action "selectRun"'];
		const setB = ['HubScheduledPage.svelte — Unmapped prop selectRun'];
		const promptsSeen: string[] = [];
		let calls = 0;

		const res = await repairUiCode(
			'base prompt',
			async (prompt, attempt) => {
				promptsSeen.push(prompt);
				calls++;
				return {
					output: { 'ui-part-code': `{"attempt":${attempt}}` },
					issues: attempt % 2 === 0 ? setA : setB
				};
			},
			5,
			6
		);

		expect(calls).toBe(3);
		expect(res.status).toBe('rule conflict');
		expect(res.ruleConflict).toEqual({ setA, setB });
		expect(res.repairAttempts).toHaveLength(3);
		expect(res.repairAttempts[2]?.error).toContain('rule conflict');
		expect(promptsSeen[1]).toContain('ONLY if the plan does not name that prop as an action of a child part');
	});
});
