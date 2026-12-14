import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	stageUiPartBundle,
	disposeUiPartStage
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransportPlan';
import { loadUiPartRemoteStage } from '../src/commands/development-tooling/factory-command/factoryRunUiPartRemoteStage';
import { runUiPartOverTransport } from '../src/commands/development-tooling/factory-command/factoryRunUiPartLocalRunner';
import { uiPartTransportSha256 } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransport';
import type { UiPartTransportInput, UiPartTransportRunner } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransport.types';
import { BoundedCommandAdapter } from '../src/adapters/execution-runtimes/BoundedCommandAdapter';
import { fileURLToPath } from 'node:url';

function makeLargeTransportInput(payloadBytes: number): UiPartTransportInput {
	const part = 'ChiefOfStaffWidget';
	const target = 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte';
	const svelte = `<section data-part="${part}"><h1>Chief</h1></section>\n`;
	const code = JSON.stringify({ files: [{ path: target, content: svelte }] });
	const planSha256 = uiPartTransportSha256('plan-large-5mb');
	const codeSha256 = uiPartTransportSha256(code);
	const row = {
		part,
		target,
		path: target,
		componentName: part,
		content: svelte,
		sharedDependencies: [],
		planSha256
	};
	const filler = 'x'.repeat(Math.floor(payloadBytes / 5));
	return {
		part,
		target,
		planCommit: 'a'.repeat(40),
		planSha256,
		'prepared-targets': [row],
		'judge-rows': [{ ...row, status: 'pending-review' }],
		'ui-part-code': code,
		'module-test-result': {
			ok: true,
			passed: true,
			codeSha256,
			paths: [target],
			parts: [part],
			planSha256
		},
		stateBatch: [
			{ state: 'closed', visualFixture: { pad: filler } },
			{ state: 'open', visualFixture: { pad: filler } },
			{ state: 'empty', visualFixture: { pad: filler } },
			{ state: 'sending', visualFixture: { pad: filler } },
			{ state: 'failed', visualFixture: { pad: filler } }
		]
	};
}

describe('UI part transport large payload (5 MB) + unique remote dir per try', () => {
	it('transfers a 5 MB payload with length + sha256 verification against a fake host folder and catches truncation before JSON.parse', () => {
		const fakeHome = mkdtempSync(join(tmpdir(), 'harness-fake-host-'));
		const input = makeLargeTransportInput(5 * 1024 * 1024);
		const staged = stageUiPartBundle(input, { localRepoRoot: process.cwd() });
		try {
			const pushStep = staged.plan.steps.find((s) => s.id === 'push-bundle')!;
			const remoteDest = pushStep.argv.at(-1)!;
			const relStage = remoteDest.replace(/^test-render-worker:/, '').replace(/\/$/, '');
			const fakeRemoteStage = join(fakeHome, relStage);
			mkdirSync(fakeRemoteStage, { recursive: true });
			for (const name of ['bundle.json', 'manifest.json', 'request.json', 'transfer.json']) {
				cpSync(join(staged.stageDir, name), join(fakeRemoteStage, name));
			}
			const reqBytes = readFileSync(join(fakeRemoteStage, 'request.json')).byteLength;
			expect(reqBytes).toBeGreaterThan(5 * 1024 * 1024);

			const attemptId = relStage.split('-').at(-1)!;
			const loaded = loadUiPartRemoteStage(fakeRemoteStage, {
				planCommit: input.planCommit,
				part: input.part,
				target: input.target,
				attemptId,
				allowVitestTesterFallback: true
			});
			expect(loaded.manifest.part).toBe(input.part);

			// Truncate request.json by 100 bytes — must fail BEFORE JSON.parse with byte-length error
			const fullReq = readFileSync(join(fakeRemoteStage, 'request.json'));
			writeFileSync(join(fakeRemoteStage, 'request.json'), fullReq.subarray(0, fullReq.byteLength - 100));
			expect(() =>
				loadUiPartRemoteStage(fakeRemoteStage, {
					planCommit: input.planCommit,
					part: input.part,
					target: input.target,
					attemptId,
					allowVitestTesterFallback: true
				})
			).toThrow(/request\.json transfer truncated: expected \d+ bytes, got \d+/);
		} finally {
			disposeUiPartStage(staged.stageDir);
			rmSync(fakeHome, { recursive: true, force: true });
		}
	});

	it('assigns a unique remote stage folder on each retry after a transient run-remote error', async () => {
		const fakeHome = mkdtempSync(join(tmpdir(), 'harness-fake-host-retry-'));
		const outDir = mkdtempSync(join(tmpdir(), 'harness-out-retry-'));
		const input = makeLargeTransportInput(1024);
		const seenStageDirs: string[] = [];
		let remoteRuns = 0;

		const runner: UiPartTransportRunner = async (argv) => {
			const cmd = argv.at(-1)!;
			if (cmd.includes('factoryRunUiPartRemote.ts')) {
				remoteRuns += 1;
				const match = cmd.match(/--stage\s+"\$HOME\/([^"]+)"/);
				const relStage = match?.[1] ?? '';
				seenStageDirs.push(relStage);
				const fakeRemoteOut = join(fakeHome, relStage, 'out');
				mkdirSync(fakeRemoteOut, { recursive: true });
				if (remoteRuns === 1) {
					return { exitCode: 255, stdout: '', stderr: 'ssh timed out' };
				}
				// Second try must be in a brand new folder (never colliding with try 1's out dir)
				return { exitCode: 1, stdout: '', stderr: 'UI part remote failed [stage=render]: stop after proving unique dir' };
			}
			return { exitCode: 0, stdout: '', stderr: '' };
		};

		try {
			await expect(
				runUiPartOverTransport(input, {
					outDir,
					localRepoRoot: process.cwd(),
					runner,
					env: { TRACKER_RUN_ID: '1' }
				})
			).rejects.toThrow(/Transport step failed: run-remote/);
			expect(remoteRuns).toBe(2);
			expect(seenStageDirs).toHaveLength(2);
			expect(seenStageDirs[0]).not.toBe(seenStageDirs[1]);
		} finally {
			rmSync(fakeHome, { recursive: true, force: true });
			rmSync(outDir, { recursive: true, force: true });
		}
	});

	it('verifies length + sha256 in factoryRunUiRender --io-dir file IPC on a 5 MB payload', async () => {
		const ioDir = mkdtempSync(join(tmpdir(), 'harness-io-5mb-'));
		const worker = fileURLToPath(
			new URL('../src/commands/development-tooling/factory-command/factoryRunUiRender.ts', import.meta.url)
		);
		try {
			const reqBuf = Buffer.from(JSON.stringify({ big: 'a'.repeat(5 * 1024 * 1024) }), 'utf8');
			const sha = createHash('sha256').update(reqBuf).digest('hex');
			// Write truncated request.json (missing last 10 bytes) with original meta
			writeFileSync(join(ioDir, 'request.json'), reqBuf.subarray(0, reqBuf.byteLength - 10));
			writeFileSync(join(ioDir, 'request.meta.json'), JSON.stringify({ bytes: reqBuf.byteLength, sha256: sha }));
			const res = await new BoundedCommandAdapter().run(
				'bun',
				['--no-install', worker, '--io-dir', ioDir],
				{ timeoutMs: 30_000, maxBuffer: 4 * 1024 * 1024 }
			);
			expect(res.code).toBe(0);
			const respBuf = readFileSync(join(ioDir, 'response.json'));
			const respMeta = JSON.parse(readFileSync(join(ioDir, 'response.meta.json'), 'utf8')) as {
				bytes: number;
				sha256: string;
			};
			expect(respBuf.byteLength).toBe(respMeta.bytes);
			expect(createHash('sha256').update(respBuf).digest('hex')).toBe(respMeta.sha256);
			const parsed = JSON.parse(respBuf.toString('utf8')) as { error?: string };
			expect(parsed.error).toBeTruthy();
		} finally {
			rmSync(ioDir, { recursive: true, force: true });
		}
	});
});
