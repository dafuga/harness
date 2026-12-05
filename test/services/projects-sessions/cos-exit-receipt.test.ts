import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CosExitReceiptService } from '../../../src/services/projects-sessions/CosExitReceiptService';
import type {
	CosExitReceipt,
	CosSessionIdentity,
	CosSessionProbe
} from '../../../src/services/projects-sessions/CosExitReceiptService.types';
import { formatCosExitReceiptSummary } from '../../../src/services/projects-sessions/cos-exit-receipt-service/cosExitReceiptFormat';
import { sanitizeCosReceiptText } from '../../../src/services/projects-sessions/cos-exit-receipt-service/cosExitReceiptSanitize';

const dirs: string[] = [];

function tempDir(): string {
	const dir = mkdtempSync(join(tmpdir(), 'cos-exit-unit-'));
	dirs.push(dir);
	return dir;
}

function sampleIdentity(overrides: Partial<CosSessionIdentity> = {}): CosSessionIdentity {
	return {
		socket: 'default',
		serverPid: 1001,
		sessionCreatedAt: 1_700_000_000_000,
		paneId: '%0',
		panePid: 2001,
		claudePid: 2002,
		currentCommand: 'claude',
		...overrides
	};
}

afterEach(() => {
	while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('CosExitReceiptService classification and restart', () => {
	it('records process-only failure when pane dies with exit status and signal', async () => {
		let now = 10_000;
		let probe: CosSessionProbe = { status: 'alive', identity: sampleIdentity() };
		const service = new CosExitReceiptService({
			stateDirectory: tempDir(),
			host: 'daniel-primary-mbp',
			probe: async () => probe,
			now: () => now
		});
		const signal = new AbortController().signal;
		expect(await service.tick(signal)).toBeNull();
		now = 20_000;
		probe = {
			status: 'pane_dead',
			identity: sampleIdentity({ claudePid: null }),
			exitStatus: 137,
			exitSignal: 9,
			deadAt: 19_000
		};
		const receipt = await service.tick(signal);
		expect(receipt).toMatchObject({
			failureMode: 'process_only',
			classification: 'unexpected_disappearance',
			lastSeenAt: 10_000,
			firstMissingAt: 20_000,
			exitStatus: 137,
			exitSignal: 9,
			restart: { status: 'not_attempted' }
		});
		expect(receipt?.identity.claudePid).toBe(2002);
	});
});

describe('CosExitReceiptService intentional stop', () => {
	it('classifies intentional handoff without triggering restart', async () => {
		let now = 10_000;
		let probe: CosSessionProbe = { status: 'alive', identity: sampleIdentity() };
		let restarted = false;
		const service = new CosExitReceiptService({
			stateDirectory: tempDir(),
			host: 'daniel-primary-mbp',
			probe: async () => probe,
			restart: async () => ({ ok: (restarted = true) }),
			now: () => now
		});
		const signal = new AbortController().signal;
		await service.tick(signal);
		now = 15_000;
		service.markIntentionalStop({ kind: 'handoff', reason: 'context handoff', panePid: 2001 });
		now = 16_000;
		probe = { status: 'missing' };
		const receipt = await service.tick(signal);
		expect(restarted).toBe(false);
		expect(receipt).toMatchObject({
			classification: 'intentional_handoff',
			stopReason: 'context handoff',
			failureMode: 'whole_tmux_loss'
		});
	});
});

describe('CosExitReceiptService restart, mirror, and redaction', () => {
	it('records supervisor restart result and new session identity', async () => {
		let now = 10_000;
		let probe: CosSessionProbe = { status: 'alive', identity: sampleIdentity() };
		const service = new CosExitReceiptService({
			stateDirectory: tempDir(),
			host: 'daniel-primary-mbp',
			probe: async () => probe,
			restart: async () => {
				probe = {
					status: 'alive',
					identity: sampleIdentity({ paneId: '%1', panePid: 3001, claudePid: 3002 })
				};
				return { ok: true };
			},
			now: () => now
		});
		const signal = new AbortController().signal;
		await service.tick(signal);
		now = 25_000;
		probe = { status: 'missing' };
		const receipt = await service.tick(signal);
		expect(receipt?.restart.status).toBe('restarted');
		expect(receipt?.restart.newIdentity?.panePid).toBe(3001);
		expect(receipt?.restart.newIdentity?.claudePid).toBe(3002);
	});
});

describe('CosExitReceiptService mirror recovery', () => {
	it('persists host-local receipt when Tracker is unavailable and mirrors on recovery', async () => {
		let now = 10_000;
		let probe: CosSessionProbe = { status: 'alive', identity: sampleIdentity() };
		let hubUp = false;
		const mirrored: CosExitReceipt[] = [];
		const service = new CosExitReceiptService({
			stateDirectory: tempDir(),
			host: 'daniel-primary-mbp',
			probe: async () => probe,
			mirror: async (receipt) => {
				if (!hubUp) throw new Error('connect ECONNREFUSED 127.0.0.1:4100');
				mirrored.push(receipt);
			},
			now: () => now
		});
		const signal = new AbortController().signal;
		await service.tick(signal);
		now = 20_000;
		probe = { status: 'missing' };
		const first = await service.tick(signal);
		expect(first?.mirror).toMatchObject({ status: 'pending', attempts: 1 });
		expect(mirrored).toHaveLength(0);
		hubUp = true;
		now = 30_000;
		await service.tick(signal);
		expect(service.listReceipts()[0].mirror).toMatchObject({
			status: 'mirrored',
			mirroredAt: 30_000
		});
		expect(mirrored).toHaveLength(1);
	});
});

describe('CosExitReceiptService redaction and formatting', () => {
	it('redacts secrets and strips control characters from receipt metadata', () => {
		const raw = 'failed with Bearer eyJhbGciOiJIUzI1NiJ9.secret and sk-proj1234567890abcdef\nline2';
		const clean = sanitizeCosReceiptText(raw);
		expect(clean).not.toContain('eyJhbGciOiJIUzI1NiJ9');
		expect(clean).not.toContain('sk-proj1234567890abcdef');
		expect(clean).toContain('[REDACTED]');
		const summary = formatCosExitReceiptSummary({
			version: 1,
			id: 'cos-exit-20000-2001',
			host: 'daniel-primary-mbp',
			sessionName: 'cos',
			identity: sampleIdentity(),
			lastSeenAt: 10_000,
			firstMissingAt: 20_000,
			failureMode: 'whole_tmux_loss',
			exitStatus: null,
			exitSignal: null,
			deadAt: null,
			classification: 'unexpected_disappearance',
			stopReason: null,
			restart: { status: 'not_attempted', at: null, newIdentity: null, error: null },
			mirror: { status: 'pending', mirroredAt: null, attempts: 0, lastError: null }
		});
		expect(summary).toContain('panePid=2001');
		expect(summary).toContain('claudePid=2002');
	});
});
