import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { executeStateReach, type UiStateReach } from '../src/commands/development-tooling/factory-command/factoryRunUiStateReach';
import { uiColorTokenIssues } from '../src/commands/development-tooling/factory-command/uiColorTokenCheck';
import { repairUiCode } from '../src/commands/development-tooling/factory-command/factoryRunUiPrompt';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';

const ROOT = join(import.meta.dirname, '..');

describe('NeedsYouAnswer 024407 regression: rejected/0 passes, rejected/2 refused, reach steps pass', () => {
	it('accepts stored rejected/0 in verifyUi + token checks and refuses stored rejected/2 (unreachable selection)', () => {
		const wiringPath = join(ROOT, 'output/ember/opus/builds/024407/NeedsYouAnswer/ui-wiring.json');
		if (!existsSync(wiringPath)) return;
		const plan = { ...JSON.parse(readFileSync(wiringPath, 'utf8')), issues: [] };
		const reused = new Set(['packages/reports/src/built/components/PageHeading.svelte']);
		const p1 = 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte';
		const p2 = 'packages/reports/src/built/components/AskAnswerForm.svelte';
		const load = (n: number) =>
			JSON.stringify({
				files: [
					{ path: p1, content: readFileSync(join(ROOT, `output/ember/opus/builds/024407/NeedsYouAnswer/rejected/${n}/${p1}`), 'utf8') },
					{ path: p2, content: readFileSync(join(ROOT, `output/ember/opus/builds/024407/NeedsYouAnswer/rejected/${n}/${p2}`), 'utf8') }
				]
			});

		const r0 = load(0);
		expect(verifyUi(plan, r0, undefined, undefined, reused)).toEqual([]);
		expect(uiColorTokenIssues(ROOT, r0.replaceAll('--hx-color-accent', '--hx-color-primary'))).toEqual([]);

		const r2Issues = verifyUi(plan, load(2), undefined, undefined, reused);
		expect(r2Issues.some((i) => i.includes('selected = $state(null)') && i.includes('Submit stays disabled forever'))).toBe(true);
	});

	it('executes NeedsYouAnswer reach steps (0/0/1/1/1 calls, double-click=1, failure keeps choice) in Chromium', async () => {
		const browser = await chromium.launch({ headless: true });
		try {
			const page = await browser.newPage();
			const mountForm = async (outcome: 'pending' | 'resolves' | 'rejects') => {
				await page.goto('about:blank');
				await page.setContent(`
					<main data-part="HubNeedsYouAnswerPage">
						<div role="radiogroup">
							<button type="button" class="ask-option" role="radio" aria-checked="false">Ship now</button>
							<button type="button" class="ask-option" role="radio" aria-checked="false">Wait</button>
						</div>
						<div class="ny-confirm-actions" style="display:none">
							<button type="button" data-action="confirmSubmit">Confirm</button>
							<button type="button" data-action="cancelConfirm">Cancel</button>
						</div>
						<p class="ny-error" style="display:none"></p>
						<p class="ny-sent" style="display:none">Answer sent</p>
						<button id="pg-submit-answer" type="button" data-action="submitAnswer" disabled>Submit answer</button>
					</main>
				`);
				await page.addScriptTag({
					content: `
						window.__harnessActionLog = [];
						let selected = null;
						let phase = 'idle';
						const radios = Array.from(document.querySelectorAll('[role="radio"]'));
						const submit = document.getElementById('pg-submit-answer');
						const confirmBox = document.querySelector('.ny-confirm-actions');
						const confirmBtn = document.querySelector('[data-action="confirmSubmit"]');
						const errEl = document.querySelector('.ny-error');
						const sentEl = document.querySelector('.ny-sent');
						const sync = () => {
							radios.forEach((r, i) => {
								r.setAttribute('aria-checked', String(selected === i));
								r.disabled = phase === 'sending' || phase === 'sent';
							});
							confirmBox.style.display = phase === 'confirming' ? 'flex' : 'none';
							sentEl.style.display = phase === 'sent' ? 'block' : 'none';
							errEl.style.display = phase === 'failed' ? 'block' : 'none';
							submit.disabled = selected === null || phase === 'sending' || phase === 'sent' || phase === 'confirming';
						};
						radios.forEach((r, i) => r.addEventListener('click', () => {
							if (phase === 'sending' || phase === 'sent') return;
							selected = i;
							if (phase === 'failed') phase = 'idle';
							sync();
						}));
						const send = () => {
							if (selected === null || phase === 'sending') return;
							phase = 'sending';
							sync();
							window.__harnessActionLog.push({ prop: 'submitAnswer', args: [{ itemId: 'ask-1', option: selected, confirmed: true }] });
							const mode = ${JSON.stringify(outcome)};
							if (mode === 'pending') return;
							if (mode === 'resolves') { phase = 'sent'; sync(); return; }
							phase = 'failed'; errEl.textContent = 'Network error'; sync();
						};
						submit.addEventListener('click', () => {
							if (selected === null || phase === 'sending' || phase === 'sent') return;
							if (phase === 'idle') { phase = 'confirming'; sync(); return; }
							send();
						});
						confirmBtn.addEventListener('click', () => { if (phase === 'confirming') send(); });
					`
				});
			};

			const cases: Array<[string, 'pending' | 'resolves' | 'rejects', UiStateReach]> = [
				['selected', 'resolves', { clicks: [{ selector: '[role="radio"]', nth: 0 }], expectDisabledBefore: ['#pg-submit-answer'], action: { prop: 'submitAnswer', outcome: 'resolves' }, expectedActionCalls: 0 }],
				['confirming', 'resolves', { clicks: [{ selector: '[role="radio"]', nth: 0 }, { selector: '#pg-submit-answer' }], expectDisabledBefore: ['#pg-submit-answer'], action: { prop: 'submitAnswer', outcome: 'resolves' }, expectedActionCalls: 0 }],
				['sending', 'pending', { clicks: [{ selector: '[role="radio"]', nth: 0 }, { selector: '#pg-submit-answer' }, { selector: '[data-action="confirmSubmit"]', doubleClick: true }], expectDisabledBefore: ['#pg-submit-answer'], action: { prop: 'submitAnswer', outcome: 'pending' }, expectedActionCalls: 1, expectedPayloadKeys: ['itemId', 'option'] }],
				['sent', 'resolves', { clicks: [{ selector: '[role="radio"]', nth: 0 }, { selector: '#pg-submit-answer' }, { selector: '[data-action="confirmSubmit"]' }], expectDisabledBefore: ['#pg-submit-answer'], action: { prop: 'submitAnswer', outcome: 'resolves' }, expectedActionCalls: 1, expectedPayloadKeys: ['itemId', 'option'] }],
				['failed', 'rejects', { clicks: [{ selector: '[role="radio"]', nth: 0 }, { selector: '#pg-submit-answer' }, { selector: '[data-action="confirmSubmit"]' }], expectDisabledBefore: ['#pg-submit-answer'], action: { prop: 'submitAnswer', outcome: 'rejects', rejectMessage: 'Network error' }, expectedActionCalls: 1, expectedPayloadKeys: ['itemId', 'option'] }]
			];
			for (const [name, outcome, reach] of cases) {
				await mountForm(outcome);
				await executeStateReach(page, 'HubNeedsYouAnswerPage', name, reach);
				if (name === 'failed') {
					const kept = await page.getAttribute('[role="radio"]', 'aria-checked');
					expect(kept).toBe('true');
				}
			}
		} finally {
			await browser.close();
		}
	});

	it('repairUiCode keeps the older round on an equal-count tie when prior faults were not all fixed', async () => {
		const prompts: string[] = [];
		await repairUiCode(
			'BASE',
			async (prompt, attempt) => {
				prompts.push(prompt);
				if (attempt === 0) return { output: { 'ui-part-code': 'ROUND0_GOOD' }, issues: ['err1'] };
				if (attempt === 1) return { output: { 'ui-part-code': 'ROUND1_REGRESSED' }, issues: ['err1'] };
				return { output: { 'ui-part-code': 'ROUND2_PASS' }, issues: [] };
			},
			2
		);
		expect(prompts[2]).toContain('ROUND0_GOOD');
		expect(prompts[2]).not.toContain('ROUND1_REGRESSED');
	});

	it('repairUiCode advances to the newest code when each single-fault attempt fixes the prior fault', async () => {
		const prompts: string[] = [];
		const res = await repairUiCode(
			'BASE',
			async (prompt, attempt) => {
				prompts.push(prompt);
				if (attempt === 0) return { output: { 'ui-part-code': 'CODE_ROUND0' }, issues: ['fault-A'] };
				if (attempt === 1) return { output: { 'ui-part-code': 'CODE_ROUND1' }, issues: ['fault-B'] };
				if (attempt === 2) return { output: { 'ui-part-code': 'CODE_ROUND2' }, issues: ['fault-C'] };
				return { output: { 'ui-part-code': 'CODE_CLEAN' }, issues: [] };
			},
			2
		);
		expect(res.issues).toEqual([]);
		expect(res.output).toEqual({ 'ui-part-code': 'CODE_CLEAN' });
		expect(prompts[1]).toContain('CODE_ROUND0');
		expect(prompts[2]).toContain('CODE_ROUND1');
		expect(prompts[2]).not.toContain('CODE_ROUND0');
		expect(prompts[3]).toContain('CODE_ROUND2');
		expect(prompts[3]).not.toContain('CODE_ROUND1');
	});
});
