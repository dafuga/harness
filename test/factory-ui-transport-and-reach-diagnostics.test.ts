import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Browser } from '@playwright/test';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { runUiPartTester } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTester';
import { serializeWorkerShot } from '../src/commands/development-tooling/factory-command/factoryRunUiRender';
import { uiStage } from '../src/commands/development-tooling/factory-command/factoryRunUiStage';
import { executeStateReach } from '../src/commands/development-tooling/factory-command/factoryRunUiStateReach';
import { executeUiPartTransport } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransportExecute';
import { buildUiPartTransportPlan } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransportPlan';
import {
	buildVisualRepairPrompt,
	classifyVisualRepairFailure,
	runUiVisualRepairLoop
} from '../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop';

const sha256 = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');

let browser: Browser;
beforeAll(async () => {
	const chromium = await loadChromium(process.cwd());
	browser = await chromium.launch({ chromiumSandbox: true });
}, 30_000);

afterAll(async () => {
	await browser?.close();
});

test('stage=schema reports ZodError issue path and message without values, and stage=bundle names file and data-part mismatch', async () => {
	const planSha = 'a'.repeat(64);
	// Schema error: prepared-targets has invalid shape -> includes path + message
	await expect(
		runUiPartTester(process.cwd(), {
			part: 'AskCard',
			target: 'packages/reports/src/built/components/AskCard.svelte',
			planSha256: planSha,
			'prepared-targets': 'not-an-array'
		})
	).rejects.toThrow(/\[stage=schema\].*expected array/i);

	// Bundle error: duplicate data-part="AskCard" (NeedsYouList 021557/021937 AskCard pattern)
	const planCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
	const askPath = 'packages/reports/src/built/components/AskCard.svelte';
	const dupCode = JSON.stringify({
		files: [
			{
				path: askPath,
				content:
					'<script lang="ts">let { ask = null }: { ask?: { title: string } | null } = $props();</script>' +
					'{#if ask}<article data-part="AskCard"><h2>{ask.title}</h2></article>{:else}<div data-part="AskCard"><p>Empty</p></div>{/if}'
			}
		]
	});
	const codeSha = sha256(dupCode);
	const row = {
		part: 'AskCard',
		target: askPath,
		path: askPath,
		componentName: 'AskCard',
		content: 'AskCard\nask -> ReadOpenAsks.read-open-asks\n',
		sharedDependencies: [],
		planSha256: planSha
	};
	await expect(
		runUiPartTester(process.cwd(), {
			part: 'AskCard',
			target: askPath,
			planCommit,
			planSha256: planSha,
			'prepared-targets': [row],
			'judge-rows': [{ ...row, status: 'pending-review' }],
			'ui-part-code': dupCode,
			'module-test-result': { ok: true, passed: true, codeSha256: codeSha }
		})
	).rejects.toThrow(/\[stage=bundle\].*file="packages\/reports\/src\/built\/components\/AskCard\.svelte": data-part markers mismatch \(expected \[AskCard\], found \[AskCard, AskCard\]\)/);
});

test('push-plan-commit acquires a per-host lock (no concurrent overlap) and retries up to 3 times on pack .keep collision', async () => {
	const workDir = mkdtempSync(join(tmpdir(), 'push-lock-test-'));
	const lockRoot = join(workDir, 'locks');
	mkdirSync(lockRoot, { recursive: true });
	try {
		const makePlan = (idx: number) => {
			const stageDir = join(workDir, `harness-ui-part-transport-test${idx}`);
			const askPath = 'packages/reports/src/built/components/AskCard.svelte';
			const code = JSON.stringify({
				files: [{ path: askPath, content: '<div data-part="AskCard">Hi</div>' }]
			});
			const planSha = 'b'.repeat(64);
			const row = {
				part: 'AskCard',
				target: askPath,
				path: askPath,
				componentName: 'AskCard',
				content: 'AskCard\n',
				sharedDependencies: [],
				planSha256: planSha
			};
			const plan = buildUiPartTransportPlan(
				{
					part: 'AskCard',
					target: askPath,
					planCommit: 'c'.repeat(40),
					planSha256: planSha,
					'prepared-targets': [row],
					'judge-rows': [{ ...row, status: 'pending-review' }],
					'ui-part-code': code,
					'module-test-result': { ok: true, passed: true, codeSha256: sha256(code) }
				},
				{ stageDir, localRepoRoot: process.cwd(), remoteRepoDir: 'projects/harness-hub-ember' }
			);
			const retDir = join(stageDir, 'returned', 'part-abc123');
			mkdirSync(retDir, { recursive: true });
			const png = Buffer.from('fake-png');
			writeFileSync(join(retDir, '1440.png'), png);
			writeFileSync(
				join(stageDir, 'returned', 'result.json'),
				JSON.stringify({
					ok: true,
					passed: true,
					part: plan.manifest.part,
					target: plan.manifest.target,
					planSha256: plan.manifest.planSha256,
					codeSha256: plan.manifest.codeSha256,
					rowSha256: plan.manifest.rowSha256,
					screenshots: [{ path: 'part-abc123/1440.png', sha256: sha256(png) }]
				})
			);
			return plan;
		};

		let activePushes = 0;
		let maxConcurrentPushes = 0;
		const pushAttempts = new Map<number, number>();
		const runFor = (idx: number) => async (argv: string[]) => {
			const cmd = argv.join(' ');
			if (cmd.includes('push') && cmd.includes('refs/harness/ui-plans/')) {
				activePushes += 1;
				maxConcurrentPushes = Math.max(maxConcurrentPushes, activePushes);
				await new Promise((r) => setTimeout(r, 40));
				const attempt = (pushAttempts.get(idx) ?? 0) + 1;
				pushAttempts.set(idx, attempt);
				activePushes -= 1;
				if (idx === 1 && attempt < 3) {
					return {
						exitCode: 1,
						stdout: '',
						stderr: "error: files 'pack-abc.keep' and 'pack-abc.keep' differ in contents"
					};
				}
			}
			return { exitCode: 0, stdout: '', stderr: '' };
		};

		const [o1, o2] = await Promise.all([
			executeUiPartTransport(makePlan(1), runFor(1), {
				env: {},
				pushLockRoot: lockRoot,
				pushRetryDelayMs: 10,
				pushMaxAttempts: 3
			}),
			executeUiPartTransport(makePlan(2), runFor(2), {
				env: {},
				pushLockRoot: lockRoot,
				pushRetryDelayMs: 10,
				pushMaxAttempts: 3
			})
		]);
		expect(o1.proof.ok).toBe(true);
		expect(o2.proof.ok).toBe(true);
		expect(maxConcurrentPushes).toBe(1);
		expect(pushAttempts.get(1)).toBe(3);
		expect(pushAttempts.get(2)).toBe(1);
	} finally {
		rmSync(workDir, { recursive: true, force: true });
	}
});

test('transport faults (host / bundle transfer) repeat the same step with the same code without calling code-part or consuming model rounds', async () => {
	const calledSteps: string[] = [];
	let attempts = 0;
	const bag: Record<string, unknown> = { 'ui-part-code': '{"files":[]}' };
	const res = await runUiVisualRepairLoop({
		triggerStep: 'test-part-and-eye-review',
		initialError:
			'PART_REVIEW_FAILED: UI part verification failed [stage=bundle]: generated Svelte bundle invalid or transfer failed (step=push-bundle exit=255 stderr=ssh connection reset)',
		bag,
		runStep: async (stepId) => {
			calledSteps.push(stepId);
			attempts += 1;
			if (attempts === 1) {
				return {
					failed: true,
					error:
						'PART_REVIEW_FAILED: UI part verification failed [stage=host]: host or transport gate failed (step=push-plan-commit exit=1 stderr=pack .keep differ)'
				};
			}
			return { failed: false };
		}
	});
	expect(res.recovered).toBe(true);
	expect(calledSteps).toEqual(['test-part-and-eye-review', 'test-part-and-eye-review']);
	expect(calledSteps).not.toContain('code-part');
	expect(bag['ui-part-code']).toBe('{"files":[]}');
	expect(res.rounds.every((r) => r.kind === 'transport-retry')).toBe(true);
});

test('reach failures preserve exact state/step/selector/expected/found through uiStage and arrive unshortened in visual-repair prompt', async () => {
	const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
	const page = await context.newPage();
	try {
		// 1. Pre-click disabled check: enabled submit button in populated
		await page.setContent(`
			<main data-part="HubNeedsYouAnswerPage">
				<button id="pg-submit-answer" type="button">Submit answer</button>
			</main>
		`);
		let preErr = '';
		try {
			await uiStage('reach-populated-1440', () =>
				executeStateReach(page, 'HubNeedsYouAnswerPage', 'populated', {
					clicks: [],
					expectedActionCalls: 0,
					expectDisabledBefore: ['button#pg-submit-answer']
				})
			);
		} catch (err) {
			preErr = (err as Error).message;
		}
		expect(preErr).toContain('populated: step=pre-check button#pg-submit-answer must be disabled before a selection, is enabled');
		expect(preErr).not.toContain('failed at reach-populated-1440');

		// 2. Click changed nothing
		await page.setContent(`
			<main data-part="HubNeedsYouAnswerPage">
				<button type="button" role="radio" aria-checked="false">Option A</button>
			</main>
		`);
		let noopErr = '';
		try {
			await uiStage('reach-1440', () =>
				executeStateReach(page, 'HubNeedsYouAnswerPage', 'selected', {
					clicks: [{ selector: '[role=radio]', nth: 0 }]
				})
			);
		} catch (err) {
			noopErr = (err as Error).message;
		}
		expect(noopErr).toContain('selected: step=click[0] click on [role=radio] 0 changed nothing');

		// 3. MouseEvent payload instead of { itemId, option }
		await page.setContent(`
			<main data-part="HubNeedsYouAnswerPage">
				<button id="confirm-btn" type="button">Confirm</button>
			</main>
		`);
		await page.evaluate(() => {
			(window as unknown as { __harnessActionCalls: number; __harnessActionLog: unknown[] }).__harnessActionCalls = 0;
			(window as unknown as { __harnessActionLog: unknown[] }).__harnessActionLog = [];
			document.getElementById('confirm-btn')!.addEventListener('click', (ev) => {
				(window as unknown as { __harnessActionCalls: number }).__harnessActionCalls += 1;
				(window as unknown as { __harnessActionLog: unknown[] }).__harnessActionLog.push({
					prop: 'submitAnswer',
					args: [ev],
					argTypes: [ev.constructor.name]
				});
			});
		});
		let payloadErr = '';
		try {
			await uiStage('reach-1440', () =>
				executeStateReach(page, 'HubNeedsYouAnswerPage', 'sending', {
					clicks: [{ selector: '#confirm-btn' }],
					action: { prop: 'submitAnswer', outcome: 'pending' },
					expectedActionCalls: 1,
					expectedPayloadKeys: ['itemId', 'option']
				})
			);
		} catch (err) {
			payloadErr = (err as Error).message;
		}
		expect(payloadErr).toMatch(/sending: step=payload payload is (?:Pointer|Mouse)Event, expected \{itemId, option\}/);

		// Verify repair loop classifies all 3 as visual-repair and keeps them unshortened
		for (const msg of [preErr, noopErr, payloadErr]) {
			const c = classifyVisualRepairFailure(msg);
			expect(c.kind).toBe('visual-repair');
			const prompt = buildVisualRepairPrompt({
				round: 1,
				triggerStep: 'test-part-and-eye-review',
				failingPart: 'HubNeedsYouAnswerPage',
				findings: c.findings,
				previousCode: '{}',
				effort: 'medium'
			});
			expect(prompt).toContain(msg);
		}
	} finally {
		await context.close();
	}
});

test('serializeWorkerShot converts both bytes and fullPage.bytes from Buffer to base64 strings (prevents failedShots stage=schema ZodError)', () => {
	const raw = Buffer.from('viewport-png');
	const full = Buffer.from('full-page-png');
	const out = serializeWorkerShot({
		width: 1440,
		height: 900,
		bytes: raw,
		sha256: sha256(raw),
		fullPage: { width: 1440, height: 1800, bytes: full, sha256: sha256(full) }
	});
	expect(typeof out.bytes).toBe('string');
	expect(out.bytes).toBe(raw.toString('base64'));
	expect(typeof out.fullPage?.bytes).toBe('string');
	expect(out.fullPage?.bytes).toBe(full.toString('base64'));
});
