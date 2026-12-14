import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkHollowFormBundle } from '../src/commands/development-tooling/factory-command/uiHollowFormChecks';
import { repairUiCode } from '../src/commands/development-tooling/factory-command/factoryRunUiPrompt';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';

const ROOT = join(import.meta.dirname, '..');

describe('hollow-form static checks (NeedsYouAnswer 021558), repair memory, and accepted-page sweep', () => {
	it('refuses NeedsYouAnswer 021558 stored rounds 0 and 1 and accepts a real interactive form sample', () => {
		const wiringPath = join(ROOT, 'output/ember/opus/builds/021558/NeedsYouAnswer/ui-wiring.json');
		if (!existsSync(wiringPath)) return;
		const plan = { ...JSON.parse(readFileSync(wiringPath, 'utf8')), issues: [] };
		const pagePath = 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte';
		const formPath = 'packages/reports/src/built/components/AskAnswerForm.svelte';

		for (const round of [0, 1]) {
			const files = [
				{ path: pagePath, content: readFileSync(join(ROOT, `output/ember/opus/builds/021558/NeedsYouAnswer/rejected/${round}/${pagePath}`), 'utf8') },
				{ path: formPath, content: readFileSync(join(ROOT, `output/ember/opus/builds/021558/NeedsYouAnswer/rejected/${round}/${formPath}`), 'utf8') }
			];
			const issues = checkHollowFormBundle(files, plan);
			expect(issues.some((i) => i.includes('onclick={submitAnswer}') && i.includes('MouseEvent'))).toBe(true);
			expect(issues.some((i) => i.includes('no generated component declares $state'))).toBe(true);
			if (round === 1) {
				expect(issues.some((i) => i.includes('role="radio"') && i.includes('aria-checked="false"'))).toBe(true);
				expect(issues.some((i) => i.includes('role="radio"') && i.includes('no interactive handler'))).toBe(true);
			}
		}

		// Correct interactive sample passes all hollow-form checks
		const goodFiles = [
			{
				path: pagePath,
				content: `<script lang="ts">
let { ask = null, submitAnswer = () => {} }: { ask?: { itemId: string; options: { label: string }[] } | null; submitAnswer?: (payload: { itemId: string; option: number }) => Promise<void> | void } = $props();
let selected = $state<number | null>(null);
</script>
<main>
  {#if ask}
    {#each ask.options as opt, i}
      <button type="button" role="radio" aria-checked={selected === i} onclick={() => { selected = i; }}>{opt.label}</button>
    {/each}
    <button id="pg-submit-answer" type="button" onclick={() => { if (selected !== null) submitAnswer({ itemId: ask.itemId, option: selected }); }}>Submit</button>
  {/if}
</main>`
			}
		];
		expect(checkHollowFormBundle(goodFiles, plan)).toEqual([]);
	});

	it('repairUiCode starts from the best previous files and lists earlier broken rules as ALREADY FIXED', async () => {
		const prompts: string[] = [];
		const res = await repairUiCode(
			'BASE_PROMPT',
			async (prompt, attempt) => {
				prompts.push(prompt);
				if (attempt === 0) {
					return {
						output: { 'ui-part-code': '{"files":[{"path":"a.svelte","content":"v0"}]}' },
						issues: ['Raw ISO date field dueAt', 'Static aria-pressed="true"']
					};
				}
				if (attempt === 1) {
					return {
						output: { 'ui-part-code': '{"files":[{"path":"a.svelte","content":"v1-best"}]}' },
						issues: ['One remaining spacing issue']
					};
				}
				return {
					output: { 'ui-part-code': '{"files":[{"path":"a.svelte","content":"v2-pass"}]}' },
					issues: []
				};
			},
			2
		);
		expect(res.issues).toEqual([]);
		expect(prompts[2]).toContain('ALREADY FIXED — keep all of these fixes intact');
		expect(prompts[2]).toContain('Raw ISO date field dueAt');
		expect(prompts[2]).toContain('Static aria-pressed="true"');
		expect(prompts[2]).toContain('v1-best');
		expect(prompts[2]).not.toContain('v0');
	});

	it('standing sweep: accepts all 11 current accepted final page builds with zero false refusals', () => {
		const buildsRoot = join(ROOT, 'output/ember/opus/builds');
		if (!existsSync(buildsRoot)) return;
		const pages = [
			'Home', 'Tasks', 'Reminders', 'Agents', 'Plans', 'Settings',
			'ProjectDetail', 'ProjectParts', 'ProjectPages', 'ProjectComponents', 'ProjectFactories'
		];
		const dirs = readdirSync(buildsRoot).sort().reverse();
		const found: Record<string, { receiptPath: string; wiringPath: string }> = {};
		const scan = (base: string) => {
			for (const page of pages) {
				if (found[page]) continue;
				const rp = join(base, page, 'run-receipt.json');
				const wp = join(base, page, 'ui-wiring.json');
				if (!existsSync(rp) || !existsSync(wp)) continue;
				try {
					const r = JSON.parse(readFileSync(rp, 'utf8'));
					if (r.status === 'passed') found[page] = { receiptPath: rp, wiringPath: wp };
				} catch {}
			}
		};
		for (const d of dirs) {
			scan(join(buildsRoot, d));
			const fb = join(buildsRoot, d, '_fallback_hydrogen');
			if (existsSync(fb)) scan(fb);
		}
		for (const page of pages) {
			const entry = found[page];
			if (!entry) continue;
			const r = JSON.parse(readFileSync(entry.receiptPath, 'utf8'));
			const acts = (r.actions ?? []).filter((a: any) => a.stepId === 'run-module-unit-tests' && a.request?.part);
			const last = acts[acts.length - 1];
			if (!last) continue;
			const plan = { ...JSON.parse(readFileSync(entry.wiringPath, 'utf8')), issues: [] };
			const reused = new Set<string>((r.reusedComponents ?? []).map((c: any) => c.path));
			const issues = verifyUi(plan, last.request.part, undefined, undefined, reused);
			expect(issues, `${page} should not be falsely refused`).toEqual([]);
		}
	});
});
