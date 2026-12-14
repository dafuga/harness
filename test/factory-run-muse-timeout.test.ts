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
					'if [ "$n" -eq 1 ]; then',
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

			const res = await museSubscription(dir, baseReq, 'hello', { bin: fakeBin, timeoutMs: 400 });
			expect(res.data).toEqual({ ok: true });
			expect(readFileSync(countFile, 'utf8').trim()).toBe('2');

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
				await museSubscription(dir, baseReq, 'hello', { bin: fakeBin, timeoutMs: 400 });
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
});
