import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
	MUSE_CODE_PART_TIMEOUT_MS,
	MUSE_DEFAULT_TIMEOUT_MS,
	museSubscription,
	museTimeoutMsForStep
} from '../src/commands/development-tooling/factory-command/factoryRunMuse';
import { emberFallbackReason } from '../src/commands/development-tooling/factory-command/factoryRunFallback';
import {
	isLimitStepFailure,
	loadLimitResumeState,
	saveLimitResumeState
} from '../src/commands/development-tooling/factory-command/factoryRunResume';
import { deriveComponentSlotMaps } from '../src/commands/development-tooling/factory-command/uiWiringSlotMap';
import { eyeReviewGuidance } from '../src/commands/development-tooling/factory-command/factoryRunUiPrompt';
import type { FactoryRunModelRequest } from '../src/commands/development-tooling/factory-command/factoryRun.types';
import { withTempDir } from './support/temporary';

const baseReq = {
	factory: 'UIBuildFactory',
	stepId: 'code-part',
	model: 'muse-ember-1.1',
	effort: 'medium',
	prompt: 'return json',
	inputs: {},
	schema: z.object({ ok: z.boolean() })
} as unknown as FactoryRunModelRequest;

function isAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

describe('factoryRunMuse timeout, retry, error classification, and child cleanup', () => {
	it('uses 420s timeout for code-part and 240s default for other steps', () => {
		expect(MUSE_CODE_PART_TIMEOUT_MS).toBe(420_000);
		expect(MUSE_DEFAULT_TIMEOUT_MS).toBe(240_000);
		expect(museTimeoutMsForStep('code-part')).toBe(420_000);
		expect(museTimeoutMsForStep('test-part-and-eye-review')).toBe(240_000);
		expect(museTimeoutMsForStep('code-part', 500)).toBe(500);
	});

	it('classifies missing muse CLI as E_MODEL_NOT_FOUND hard stop (no retry, no fallback)', async () => {
		await withTempDir('muse-missing-', async (dir) => {
			const missingBin = join(dir, 'no-such-muse-cli');
			let caught: unknown;
			try {
				await museSubscription(dir, baseReq, 'hello', { bin: missingBin, timeoutMs: 1000 });
			} catch (err) {
				caught = err;
			}
			expect(caught).toBeInstanceOf(Error);
			const err = caught as Error & { code?: string; repairAttempts?: unknown[] };
			expect(err.code).toBe('E_MODEL_NOT_FOUND');
			expect(err.message).toContain('not found');
			expect(err.message).toContain('ENOENT');
			expect(err.repairAttempts).toBeUndefined();
			expect(
				emberFallbackReason(
					[{ rungIndex: 0, model: 'muse-ember-1.1', effort: 'medium', status: 'failed', costUsd: 0, error: err.message }],
					err
				)
			).toBeUndefined();
		});
	});

	it('classifies non-executable muse CLI as E_MODEL_SPAWN (not unavailable)', async () => {
		await withTempDir('muse-spawn-', async (dir) => {
			const badBin = join(dir, 'not-exec-muse');
			writeFileSync(badBin, '#!/bin/sh\necho hi\n');
			chmodSync(badBin, 0o644);
			let caught: unknown;
			try {
				await museSubscription(dir, baseReq, 'hello', { bin: badBin, timeoutMs: 1000 });
			} catch (err) {
				caught = err;
			}
			expect(caught).toBeInstanceOf(Error);
			const err = caught as Error & { code?: string };
			expect(err.code).toBe('E_MODEL_SPAWN');
			expect(err.message).toContain('spawn error');
		});
	});

	it('retries once on timeout, succeeds if retry completes, and kills timed-out child + nested descendant', async () => {
		await withTempDir('muse-timeout-recover-', async (dir) => {
			const fakeBin = join(dir, 'fake-muse.sh');
			const flagFile = join(dir, 'attempt1.flag');
			const countFile = join(dir, 'count.txt');
			const pidFile = join(dir, 'pids.txt');
			writeFileSync(
				fakeBin,
				[
					'#!/bin/sh',
					`echo x >> "${countFile}"`,
					`if [ ! -f "${flagFile}" ]; then`,
					`  touch "${flagFile}"`,
					'  sleep 30 &',
					'  child=$!',
					`  echo "$$ $child" > "${pidFile}"`,
					'  wait "$child"',
					'  exit 0',
					'fi',
					'echo \'{"ok": true}\''
				].join('\n')
			);
			chmodSync(fakeBin, 0o755);

			const res = await museSubscription(dir, baseReq, 'hello', {
				bin: fakeBin,
				timeoutMs: 800,
				limiter: { stateDir: join(dir, 'limiter'), traceDir: join(dir, 'empty-trace'), pollMs: 15 }
			});
			expect(res.data).toEqual({ ok: true });
			expect(readFileSync(countFile, 'utf8').trim().split('\n')).toHaveLength(2);

			const [wrapperPid, childPid] = readFileSync(pidFile, 'utf8')
				.trim()
				.split(/\s+/)
				.map(Number);
			expect(wrapperPid).toBeGreaterThan(0);
			expect(childPid).toBeGreaterThan(0);
			expect(isAlive(wrapperPid)).toBe(false);
			expect(isAlive(childPid)).toBe(false);
		});
	});

	it('records both timeout attempts and hands off to normal fallback after retry also times out', async () => {
		await withTempDir('muse-timeout-fail-', async (dir) => {
			const fakeBin = join(dir, 'fake-muse-hang.sh');
			const countFile = join(dir, 'count.txt');
			const pidFile = join(dir, 'pids.txt');
			writeFileSync(countFile, '0');
			writeFileSync(
				fakeBin,
				[
					'#!/bin/sh',
					`n=$(cat "${countFile}")`,
					'n=$((n + 1))',
					`echo "$n" > "${countFile}"`,
					'sleep 30 &',
					'child=$!',
					`echo "$$ $child" >> "${pidFile}"`,
					'wait "$child"'
				].join('\n')
			);
			chmodSync(fakeBin, 0o755);

			let caught: unknown;
			try {
				await museSubscription(dir, baseReq, 'hello', {
					bin: fakeBin,
					timeoutMs: 400,
					limiter: { stateDir: join(dir, 'limiter'), pollMs: 15 }
				});
			} catch (err) {
				caught = err;
			}
			expect(readFileSync(countFile, 'utf8').trim()).toBe('2');
			expect(caught).toBeInstanceOf(Error);
			const err = caught as Error & {
				code?: string;
				repairAttempts?: Array<{ attempt: number; status: string; error?: string }>;
			};
			expect(err.code).toBe('E_MODEL_TIMEOUT');
			expect(err.message).toMatch(/timed out after \d+s/);
			expect(err.repairAttempts).toHaveLength(2);
			expect(err.repairAttempts?.[0].error).toContain('timed out');
			expect(err.repairAttempts?.[1].error).toContain('timed out');

			const fallback = emberFallbackReason(
				[{ rungIndex: 0, model: 'muse-ember-1.1', effort: 'medium', status: 'failed', costUsd: 0, error: err.message }],
				err
			);
			expect(fallback).toEqual({ fromModel: 'muse-ember-1.1', reason: 'ember-timed-out' });

			const pids = readFileSync(pidFile, 'utf8')
				.trim()
				.split(/\s+/)
				.map(Number);
			expect(pids.length).toBe(4);
			for (const pid of pids) expect(isAlive(pid)).toBe(false);
		});
	});

	it('classifies retrying meta model stream until timeout and empty exit as PROVIDER_DOWN (no retry, resumable with last bundle)', async () => {
		await withTempDir('muse-provider-down-', async (dir) => {
			// 1. Retrying meta model stream until timeout
			const streamBin = join(dir, 'fake-muse-stream.sh');
			const countFile = join(dir, 'count.txt');
			writeFileSync(countFile, '0');
			writeFileSync(
				streamBin,
				[
					'#!/bin/sh',
					`n=$(cat "${countFile}")`,
					'n=$((n + 1))',
					`echo "$n" > "${countFile}"`,
					'echo "retrying meta model stream" >&2',
					'sleep 30'
				].join('\n')
			);
			chmodSync(streamBin, 0o755);

			let caught: unknown;
			try {
				await museSubscription(dir, baseReq, 'hello', {
					bin: streamBin,
					timeoutMs: 350,
					limiter: { stateDir: join(dir, 'limiter'), traceDir: join(dir, 'empty-trace'), pollMs: 15 }
				});
			} catch (err) {
				caught = err;
			}
			expect(readFileSync(countFile, 'utf8').trim()).toBe('1');
			const err = caught as Error & { code?: string };
			expect(err.code).toBe('PROVIDER_DOWN');
			expect(err.message).toContain('retrying meta model stream');
			expect(
				emberFallbackReason(
					[{ rungIndex: 0, model: 'muse-ember-1.1', effort: 'medium', status: 'failed', costUsd: 0, error: err.message }],
					err
				)
			).toEqual({ fromModel: 'muse-ember-1.1', reason: 'ember-unavailable' });

			// Verify PROVIDER_DOWN is resumable and saves/reloads the last bundle cleanly
			const failedReceipt = {
				stepId: 'code-part',
				status: 'failed' as const,
				attempts: 0,
				costUsd: 0,
				outputs: [],
				error: err.message,
				errorCode: 'PROVIDER_DOWN'
			};
			expect(isLimitStepFailure(failedReceipt)).toBe(true);
			const code = JSON.stringify({ files: [{ path: 'HubTasksPage.svelte', content: '<main/>' }] });
			const resumeDir = join(dir, 'out');
			saveLimitResumeState(resumeDir, {
				name: 'UIBuildFactory',
				flow: 'build-approved-ui-page',
				stoppedAt: 'code-part',
				failedReceipt,
				priorReceipts: [{ stepId: 'validate-build-request', status: 'passed', attempts: 1, costUsd: 0, outputs: [] }],
				bag: { planSha256: 'a'.repeat(64), planCommit: 'b'.repeat(40), 'ui-part-code': code }
			});
			const loaded = loadLimitResumeState(
				resumeDir,
				'UIBuildFactory',
				'build-approved-ui-page',
				['validate-build-request', 'code-part', 'test-part-and-eye-review'],
				{ planSha256: 'a'.repeat(64), planCommit: 'b'.repeat(40) }
			);
			expect(loaded.errorCode).toBe('PROVIDER_DOWN');
			expect(loaded.stoppedAt).toBe('code-part');
			expect(loaded.bag['ui-part-code']).toBe(code);

			// 2. Clear 503 / overloaded text on exit -> PROVIDER_DOWN
			const overloadedBin = join(dir, 'fake-muse-503.sh');
			writeFileSync(overloadedBin, '#!/bin/sh\necho "HTTP 503 Service Unavailable: upstream overloaded" >&2\nexit 1\n');
			chmodSync(overloadedBin, 0o755);
			let overloadedErr: unknown;
			try {
				await museSubscription(dir, baseReq, 'hello', {
					bin: overloadedBin,
					timeoutMs: 1000,
					limiter: { stateDir: join(dir, 'lim-503'), traceDir: join(dir, 'empty-trace'), initialBackoffMs: 20, pollMs: 15 }
				});
			} catch (e) {
				overloadedErr = e;
			}
			expect((overloadedErr as Error & { code?: string }).code).toBe('PROVIDER_DOWN');

			// 3. Expired sign-in / 401 -> AUTH_REQUIRED hard stop (never PROVIDER_DOWN, no fallback)
			const authBin = join(dir, 'fake-muse-auth.sh');
			writeFileSync(authBin, '#!/bin/sh\necho "Error 401: not logged in, session expired" >&2\nexit 1\n');
			chmodSync(authBin, 0o755);
			let authErr: unknown;
			try {
				await museSubscription(dir, baseReq, 'hello', {
					bin: authBin,
					timeoutMs: 1000,
					limiter: { stateDir: join(dir, 'lim-auth'), traceDir: join(dir, 'empty-trace'), pollMs: 15 }
				});
			} catch (e) {
				authErr = e;
			}
			const aErr = authErr as Error & { code?: string };
			expect(aErr.code).toBe('AUTH_REQUIRED');
			expect(aErr.message).toContain('sign-in required');
			expect(
				emberFallbackReason(
					[{ rungIndex: 0, model: 'muse-ember-1.1', effort: 'medium', status: 'failed', costUsd: 0, error: aErr.message }],
					aErr
				)
			).toBeUndefined();

			// 4. Plain empty exit (code 0 without outage text) -> E_MODEL_EXEC (NOT PROVIDER_DOWN)
			const emptyBin = join(dir, 'fake-muse-empty.sh');
			writeFileSync(emptyBin, '#!/bin/sh\nexit 0\n');
			chmodSync(emptyBin, 0o755);
			let emptyErr: unknown;
			try {
				await museSubscription(dir, baseReq, 'hello', {
					bin: emptyBin,
					timeoutMs: 1000,
					limiter: { stateDir: join(dir, 'lim-empty'), traceDir: join(dir, 'empty-trace'), pollMs: 15 }
				});
			} catch (e) {
				emptyErr = e;
			}
			expect((emptyErr as Error & { code?: string }).code).toBe('E_MODEL_EXEC');
			expect((emptyErr as Error).message).toContain('exit 0');

			// 5. Wrong argument / missing file with secrets in stderr -> E_MODEL_EXEC with exit code + scrubbed stderr tail
			const badArgBin = join(dir, 'fake-muse-badarg.sh');
			writeFileSync(
				badArgBin,
				[
					'#!/bin/sh',
					'echo "debug: Authorization: Bearer secret-live-token-1234567890" >&2',
					'echo "debug: api_key=sk-supersecretkey9876543210" >&2',
					'echo "error: unknown flag --bad-flag" >&2',
					'exit 2'
				].join('\n')
			);
			chmodSync(badArgBin, 0o755);
			let badArgErr: unknown;
			try {
				await museSubscription(dir, baseReq, 'hello', {
					bin: badArgBin,
					timeoutMs: 1000,
					limiter: { stateDir: join(dir, 'lim-badarg'), traceDir: join(dir, 'empty-trace'), pollMs: 15 }
				});
			} catch (e) {
				badArgErr = e;
			}
			const bErr = badArgErr as Error & { code?: string };
			expect(bErr.code).toBe('E_MODEL_EXEC');
			expect(bErr.message).toContain('exit 2');
			expect(bErr.message).toContain('unknown flag --bad-flag');
			expect(bErr.message).not.toContain('secret-live-token-1234567890');
			expect(bErr.message).not.toContain('sk-supersecretkey9876543210');
			expect(bErr.message).toContain('[redacted]');
		});
	});

	it('maps TaskCard Open task to anchor a.ny-review, omits kind-varying .ny-glyph, and adds navigation link rule to eyeReviewGuidance', () => {
		const html = `<main><article class="hx-card"><span class="ny-glyph"></span><p class="ny-project">Hub</p><p class="ny-kind">active</p><h2 class="ny-q">Ship v12</h2><button class="ny-review">Open task</button></article></main>`;
		const maps = deriveComponentSlotMaps('HubTasksPage', [{ viewport: 'desktop', html }], [
			{
				kind: 'field',
				selector: 'article.hx-card',
				component: 'packages/reports/src/built/components/TaskCard.svelte',
				prop: 'task'
			}
		]);
		expect(maps).toHaveLength(1);
		const reviewSlot = maps[0].slots.find((s) => s.source === 'fixed:Open task');
		expect(reviewSlot?.selector).toBe('a.ny-review');
		const glyphSlot = maps[0].slots.find((s) => s.selector === '.ny-glyph');
		expect(glyphSlot?.droppedReason).toContain('TaskSummary has no kind field');

		const guidance = eyeReviewGuidance('test-part-and-eye-review', {});
		expect(guidance).toContain('Navigation link rule');
		expect(guidance).toContain('<a> links, NEVER <button>');
	});
});
