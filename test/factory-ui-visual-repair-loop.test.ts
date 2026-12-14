import { describe, expect, test } from 'vitest';

const PLANS_002450_ERROR =
	'PART_REVIEW_FAILED: UI part verification failed [stage=remote-runner]: remote runner failed; check remote repo checkout, pinned planCommit, and remote tester setup (step=run-remote exit=1 stderr=UI part remote failed: Eye review hard check failed (state="populated", part="HubPlansPage", viewport=390x844): Content or controls overflow/clip outside card (button, svg))';

describe('UI visual/eye-review repair loop', () => {
	test('classifies Plans 002450 overflow as visual-repair and host/transport/timeout as transport-retry', async () => {
		const { classifyVisualRepairFailure } = await import(
			'../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop'
		);

		const visual = classifyVisualRepairFailure(PLANS_002450_ERROR);
		expect(visual.kind).toBe('visual-repair');
		expect(visual.failingPart).toBe('HubPlansPage');
		expect(visual.findings).toContain('390x844');
		expect(visual.findings).toContain('overflow/clip outside card (button, svg)');

		for (const infraErr of [
			'PART_REVIEW_FAILED: UI part verification failed [stage=host]: run on remote-builder',
			'Transport step failed: push-bundle exit=255 ssh connection refused',
			'UI part verification timed out at page-open',
			'Remote out dir already exists: /tmp/run-123'
		]) {
			const res = classifyVisualRepairFailure(infraErr);
			expect(res.kind).toBe('transport-retry');
		}
	});

	test('repairs failing part up to 3 rounds, elevates round 3 to effort=high, and records every round', async () => {
		const { runUiVisualRepairLoop } = await import(
			'../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop'
		);
		const executed: Array<{ stepId: string; repair?: Record<string, unknown> }> = [];
		const bag: Record<string, unknown> = {
			'ui-part-code': JSON.stringify({
				files: [
					{ path: 'packages/reports/src/built/pages/HubPlansPage.svelte', content: '<main>v0</main>' },
					{ path: 'packages/reports/src/built/components/PlanCard.svelte', content: '<article>card</article>' }
				]
			})
		};
		let reviewCalls = 0;
		const res = await runUiVisualRepairLoop({
			triggerStep: 'test-part-and-eye-review',
			initialError: PLANS_002450_ERROR,
			bag,
			runStep: async (stepId) => {
				const repair = bag._uiVisualRepair
					? { ...(bag._uiVisualRepair as Record<string, unknown>) }
					: undefined;
				executed.push({ stepId, repair });
				if (stepId === 'code-part') {
					bag['ui-part-code'] = JSON.stringify({
						files: [{ path: 'packages/reports/src/built/pages/HubPlansPage.svelte', content: `<main>r${repair?.round}</main>` }]
					});
					return { failed: false };
				}
				if (stepId === 'test-part-and-eye-review') {
					reviewCalls++;
					if (reviewCalls < 3) return { failed: true, error: PLANS_002450_ERROR };
					return { failed: false };
				}
				return { failed: false };
			}
		});

		expect(res.recovered).toBe(true);
		expect(res.rounds).toHaveLength(3);
		expect(res.rounds[0]).toMatchObject({ round: 1, kind: 'visual-repair', failingPart: 'HubPlansPage', effort: 'medium', outcome: 'failed' });
		expect(res.rounds[1]).toMatchObject({ round: 2, kind: 'visual-repair', failingPart: 'HubPlansPage', effort: 'medium', outcome: 'failed' });
		expect(res.rounds[2]).toMatchObject({ round: 3, kind: 'visual-repair', failingPart: 'HubPlansPage', effort: 'high', outcome: 'passed' });
		expect(bag._uiVisualRepair).toBeUndefined();
		const codeCalls = executed.filter((e) => e.stepId === 'code-part');
		expect(codeCalls).toHaveLength(3);
		expect(codeCalls[2].repair?.effort).toBe('high');
	});

	test('transport/host/timeout failure retries the same source without calling code-part', async () => {
		const { runUiVisualRepairLoop } = await import(
			'../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop'
		);
		const executed: string[] = [];
		const originalCode = JSON.stringify({ files: [{ path: 'a.svelte', content: '<main>orig</main>' }] });
		const bag: Record<string, unknown> = { 'ui-part-code': originalCode };
		const res = await runUiVisualRepairLoop({
			triggerStep: 'test-part-and-eye-review',
			initialError: 'PART_REVIEW_FAILED: UI part verification failed [stage=host]: ssh timed out',
			bag,
			runStep: async (stepId) => {
				executed.push(stepId);
				return { failed: false };
			}
		});
		expect(res.recovered).toBe(true);
		expect(executed).toEqual(['test-part-and-eye-review']);
		expect(bag['ui-part-code']).toBe(originalCode);
		expect(res.rounds).toHaveLength(1);
		expect(res.rounds[0]).toMatchObject({ round: 1, kind: 'transport-retry', outcome: 'passed' });
	});

	test('run-test-factory visual failure re-runs code-part through land-wave and run-test-factory', async () => {
		const { runUiVisualRepairLoop } = await import(
			'../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop'
		);
		const executed: string[] = [];
		const bag: Record<string, unknown> = {
			'ui-part-code': JSON.stringify({ files: [{ path: 'HubTaskDetailPage.svelte', content: '<main/>' }] })
		};
		const res = await runUiVisualRepairLoop({
			triggerStep: 'run-test-factory',
			initialError: 'Eye review hard check failed (state="error", part="HubTaskDetailPage", viewport=1440x900): Rendered card without a title',
			bag,
			runStep: async (stepId) => {
				executed.push(stepId);
				return { failed: false };
			}
		});
		expect(res.recovered).toBe(true);
		expect(executed).toEqual([
			'code-part',
			'run-module-unit-tests',
			'test-part-and-eye-review',
			'land-wave',
			'run-test-factory'
		]);
		expect(res.rounds[0]).toMatchObject({ triggerStep: 'run-test-factory', failingPart: 'HubTaskDetailPage', outcome: 'passed' });
	});

	test('buildVisualRepairPrompt includes failing part, exact findings, and previous source', async () => {
		const { buildVisualRepairPrompt } = await import(
			'../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop'
		);
		const prompt = buildVisualRepairPrompt({
			round: 2,
			triggerStep: 'test-part-and-eye-review',
			failingPart: 'HubPlansPage',
			findings: 'Eye review hard check failed (state="populated", part="HubPlansPage", viewport=390x844): Content or controls overflow/clip outside card (button, svg)',
			previousCode: '{"files":[{"path":"HubPlansPage.svelte","content":"<main/>"}]}',
			effort: 'medium'
		});
		expect(prompt).toContain('HubPlansPage');
		expect(prompt).toContain('390x844');
		expect(prompt).toContain('overflow/clip outside card');
		expect(prompt).toContain('HubPlansPage.svelte');
		expect(prompt).toContain('Repair ONLY');
	});

	test('passes all earlier round findings into subsequent rounds and stops early on contradicting findings', async () => {
		const { runUiVisualRepairLoop, buildVisualRepairPrompt } = await import(
			'../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop'
		);
		const promptsSeen: string[] = [];
		const bag: Record<string, unknown> = {
			'ui-part-code': JSON.stringify({ files: [{ path: 'HubTaskDetailPage.svelte', content: '<main/>' }] })
		};
		const FINDING_A =
			'Eye review hard check failed (state="populated", part="HubTaskDetailPage", viewport=1440x900): Heading alignment mismatch at 1440x900: <h1> left (77px) differs from first card/list left (24px) by 53px';
		const FINDING_B =
			'Eye review rejected (state="populated", part="HubTaskDetailPage", viewport=1440x900): Missing glyph, eyebrow and status pill from approved design';

		// Round 0 (initial): FINDING_A -> Round 1 fixes A, hits FINDING_B -> Round 2 fixes B, brings back FINDING_A!
		// Loop must stop at Round 2 with "contradicting findings" instead of burning Round 3.
		let reviewIdx = 0;
		const res = await runUiVisualRepairLoop({
			triggerStep: 'test-part-and-eye-review',
			initialError: FINDING_A,
			bag,
			runStep: async (stepId) => {
				if (stepId === 'code-part') {
					promptsSeen.push(buildVisualRepairPrompt(bag._uiVisualRepair as never));
					return { failed: false };
				}
				if (stepId === 'test-part-and-eye-review') {
					reviewIdx++;
					if (reviewIdx === 1) return { failed: true, error: FINDING_B };
					if (reviewIdx === 2) return { failed: true, error: FINDING_A };
				}
				return { failed: false };
			}
		});

		expect(res.recovered).toBe(false);
		expect(res.rounds).toHaveLength(2);
		expect(promptsSeen[1]).toContain('Heading alignment mismatch');
		expect(promptsSeen[1]).toContain('Missing glyph');
		expect(res.lastError).toMatch(/contradicting findings/i);
		expect(res.lastError).toContain('Heading alignment mismatch');
		expect(res.lastError).toContain('Missing glyph');
	});

	test('Plans 003730 & Tasks 003731: tester/proof/fixture faults never recode; retry step once then stop with tester error', async () => {
		const { classifyVisualRepairFailure, runUiVisualRepairLoop } = await import(
			'../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop'
		);
		for (const testerErr of [
			'[PlanCard state=disabled] TEST_FACTORY_FAILED: Stale screenshot proof for PlanCard populated desktop ; [PlanCard state=empty] PART_REVIEW_FAILED: Visual fixture prop type mismatch (state="empty")',
			'[PlanCard state=disabled] TEST_FACTORY_FAILED: Mismatched screenshot proof for PlanCard pending approval desktop',
			'Landed targets must match the tested module'
		]) {
			expect(classifyVisualRepairFailure(testerErr).kind).toBe('transport-retry');
		}
		const executed: string[] = [];
		const origCode = JSON.stringify({ files: [{ path: 'HubPlansPage.svelte', content: '<main>accepted</main>' }] });
		const bag: Record<string, unknown> = { 'ui-part-code': origCode };
		const res = await runUiVisualRepairLoop({
			triggerStep: 'run-test-factory',
			initialError: '[PlanCard state=disabled] TEST_FACTORY_FAILED: Mismatched screenshot proof for PlanCard pending approval desktop',
			bag,
			runStep: async (stepId) => {
				executed.push(stepId);
				return { failed: true, error: 'Mismatched screenshot proof' };
			}
		});
		expect(res.recovered).toBe(false);
		expect(executed).toEqual(['run-test-factory', 'run-test-factory']);
		expect(bag['ui-part-code']).toBe(origCode);
		expect(res.rounds).toHaveLength(2);
		expect(res.rounds.every((r) => r.kind === 'transport-retry')).toBe(true);
	});

	test('ReferenceError / TDZ classification decides by origin: harness/tester frame -> transport-retry, generated page or unknown -> visual-repair', async () => {
		const { classifyVisualRepairFailure } = await import(
			'../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop'
		);
		// Harness/tester origin -> transport-retry (never recode)
		expect(
			classifyVisualRepairFailure(
				"ReferenceError: Cannot access 'partTesterProof' before initialization at factoryRunUiPartTester.ts:42"
			).kind
		).toBe('transport-retry');
		expect(
			classifyVisualRepairFailure(
				'ReferenceError: helper is not defined at src/commands/development-tooling/factory-command/factoryRunUiRender.ts:18'
			).kind
		).toBe('transport-retry');
		// Generated page origin -> visual-repair (Ember repairs it)
		expect(
			classifyVisualRepairFailure(
				'pageerror@1440: ReferenceError: tasks is not defined in packages/reports/src/built/pages/HubTasksPage.svelte'
			).kind
		).toBe('visual-repair');
		expect(
			classifyVisualRepairFailure(
				"Cannot access 'sortedItems' before initialization in src/pages/ProjectPages.svelte"
			).kind
		).toBe('visual-repair');
		// Unknown origin -> visual-repair (Ember repairs it)
		expect(classifyVisualRepairFailure('ReferenceError: foo is not defined').kind).toBe('visual-repair');
	});

	test('Visual fixture prop type mismatch on a PAGE is a page fault (visual-repair), while on a child card it stays transport-retry', async () => {
		const { classifyVisualRepairFailure } = await import(
			'../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop'
		);
		expect(
			classifyVisualRepairFailure(
				'[HubProjectDetailPage state=empty] PART_REVIEW_FAILED: Visual fixture prop type mismatch (state="empty", part="HubProjectDetailPage")'
			).kind
		).toBe('visual-repair');
		expect(
			classifyVisualRepairFailure(
				'[PlanCard state=empty] PART_REVIEW_FAILED: Visual fixture prop type mismatch (state="empty", part="PlanCard")'
			).kind
		).toBe('transport-retry');
	});

	test('Reminders 012519 sequence: tester fault repeats once without recoding; if repeat finds real page fault, full 3-round visual repair loop runs and round 3 requests Hydrogen fallback', async () => {
		const { runUiVisualRepairLoop } = await import(
			'../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop'
		);
		const executed: Array<{ stepId: string; round?: number; fallback?: boolean }> = [];
		const bag: Record<string, unknown> = {
			'ui-part-code': JSON.stringify({ files: [{ path: 'HubRemindersPage.svelte', content: '<main>v0</main>' }] })
		};
		let reviewCalls = 0;
		const res = await runUiVisualRepairLoop({
			triggerStep: 'test-part-and-eye-review',
			initialError: "Cannot access 'partTesterProof' before initialization.",
			bag,
			runStep: async (stepId) => {
				const rep = bag._uiVisualRepair as { round?: number; preferFallbackModel?: boolean } | undefined;
				executed.push({ stepId, round: rep?.round, fallback: rep?.preferFallbackModel });
				if (stepId === 'test-part-and-eye-review') {
					reviewCalls++;
					// Call 1 = transport repeat -> finds REAL page fault!
					if (reviewCalls === 1) {
						return {
							failed: true,
							error: 'Eye review hard check failed (state="populated", part="HubRemindersPage", viewport=1440x900): Title block touches content below at 1440x900 (gap=0px < 16px)'
						};
					}
					// Calls 2 & 3 = visual rounds 1 & 2 still fail
					if (reviewCalls <= 3) {
						return {
							failed: true,
							error: 'Eye review hard check failed (state="populated", part="HubRemindersPage", viewport=1440x900): Title block touches content below at 1440x900 (gap=4px < 16px)'
						};
					}
					// Call 4 = visual round 3 (Hydrogen high-effort) PASSES!
					return { failed: false };
				}
				return { failed: false };
			}
		});

		expect(res.recovered).toBe(true);
		const codeCalls = executed.filter((e) => e.stepId === 'code-part');
		// All 3 visual repair rounds were available (tester repeat did NOT consume a visual round!)
		expect(codeCalls).toHaveLength(3);
		expect(codeCalls[2]).toMatchObject({ stepId: 'code-part', round: 3, fallback: true });
		expect(res.rounds[0].kind).toBe('transport-retry');
		expect(res.rounds.filter((r) => r.kind === 'visual-repair')).toHaveLength(3);
	});

	test('ChiefOfStaffWidget 101030: code-caused render errors (undeclared fixture prop, each_key_duplicate, mount exception) route to visual-repair even with findings file', async () => {
		const { buildVisualRepairPrompt, classifyVisualRepairFailure, runUiVisualRepairLoop } = await import(
			'../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop'
		);
		const chiefErr =
			'PART_REVIEW_FAILED: UI part verification failed [stage=remote-runner]: remote runner failed; check remote repo checkout, pinned planCommit, and remote tester setup (step=run-remote exit=1 stderr=UI part remote failed [stage=render]: Undeclared visual fixture prop (state="populated"))';
		const dupKeyErr =
			'PART_REVIEW_FAILED: UI part verification failed [stage=remote-runner]: (step=run-remote exit=1 stderr=UI part remote failed [stage=render]: Render or resource error (state="populated", viewport=1440x900): pageerror@each_key_duplicate)';
		const mountErr =
			'PART_REVIEW_FAILED: UI part verification failed [stage=remote-runner]: (step=run-remote exit=1 stderr=UI part remote failed [stage=render]: Render or resource error (state="populated", viewport=1440x900): pageerror@TypeError: Cannot read properties of undefined)';

		for (const err of [chiefErr, dupKeyErr, mountErr]) {
			expect(classifyVisualRepairFailure(err).kind).toBe('visual-repair');
		}

		const prompts: string[] = [];
		const bag: Record<string, unknown> = {
			'ui-part-code': JSON.stringify({ files: [{ path: 'ChiefOfStaffWidget.svelte', content: '<section></section>' }] })
		};
		const res = await runUiVisualRepairLoop({
			triggerStep: 'test-part-and-eye-review',
			initialError: chiefErr,
			coordinatorFindings: 'Keep status dot green only when online.',
			bag,
			runStep: async (stepId) => {
				if (stepId === 'code-part') {
					prompts.push(buildVisualRepairPrompt(bag._uiVisualRepair as never));
					return { failed: false };
				}
				return { failed: false };
			}
		});
		expect(res.recovered).toBe(true);
		expect(res.rounds).toHaveLength(1);
		expect(res.rounds[0].kind).toBe('visual-repair');
		expect(prompts[0]).toContain('Undeclared visual fixture prop');
		expect(prompts[0]).toContain('Keep status dot green only when online.');
	});

	test('ChiefOfStaffWidget 101030: host errors (tunnel drop, checkout mismatch, pin missing) stay host errors with zero model calls', async () => {
		const { runUiVisualRepairLoop } = await import(
			'../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop'
		);
		for (const hostErr of [
			'MB2 not reachable: Connection closed by UNKNOWN port 65535',
			'PART_REVIEW_FAILED: UI part verification failed [stage=remote-runner]: (step=run-remote exit=1 stderr=Command commit mismatch: expected abc got def)',
			'PART_REVIEW_FAILED: UI part verification failed [stage=host]: (step=run-remote exit=42 stderr=HARNESS_PLAN_COMMIT_MISSING=1)'
		]) {
			const calls: string[] = [];
			const res = await runUiVisualRepairLoop({
				triggerStep: 'test-part-and-eye-review',
				initialError: hostErr,
				coordinatorFindings: 'Keep status dot green only when online.',
				bag: {},
				runStep: async (stepId) => {
					calls.push(stepId);
					return { failed: true, error: hostErr };
				}
			});
			expect(res.recovered).toBe(false);
			expect(calls).toEqual([]);
			expect(res.rounds).toEqual([]);
		}
	});
});
