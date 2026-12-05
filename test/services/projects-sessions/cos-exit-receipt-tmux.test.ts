import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CosExitReceiptService } from '../../../src/services/projects-sessions/CosExitReceiptService';
import type { CosExitReceipt } from '../../../src/services/projects-sessions/CosExitReceiptService.types';
import { createCosTmuxProbe } from '../../../src/services/projects-sessions/cos-exit-receipt-service/cosTmuxProbe';

const tmuxBin = resolveTmux();
const dirs: string[] = [];
const sockets: string[] = [];

function resolveTmux(): string | null {
	try {
		return execFileSync('which', ['tmux'], { encoding: 'utf8' }).trim() || null;
	} catch {
		return null;
	}
}

function makeFixture() {
	const dir = mkdtempSync(join(tmpdir(), 'cos-exit-e2e-'));
	dirs.push(dir);
	const socket = `cos-e2e-${process.pid}-${Date.now()}-${sockets.length}`;
	sockets.push(socket);
	return { dir, socket, sessionName: 'cos-disposable' };
}

function runTmux(socket: string, args: string[]) {
	execFileSync(tmuxBin!, ['-L', socket, ...args], { stdio: 'ignore' });
}

function createFixtureService(fixture: ReturnType<typeof makeFixture>) {
	const mirrored: CosExitReceipt[] = [];
	let trackerAvailable = false;
	const { dir, socket, sessionName } = fixture;
	const service = new CosExitReceiptService({
		stateDirectory: dir,
		host: 'daniel-primary-mbp',
		sessionName,
		probe: createCosTmuxProbe({ tmux: tmuxBin!, socket, sessionName, processNames: ['sleep'] }),
		mirror: async (receipt) => {
			if (!trackerAvailable) throw new Error('Tracker hub unavailable');
			mirrored.push(receipt);
		},
		restart: async (receipt) => {
			const args =
				receipt.failureMode === 'process_only'
					? ['respawn-pane', '-k', '-t', sessionName, 'sleep', '30']
					: ['new-session', '-d', '-s', sessionName, 'sleep', '30'];
			runTmux(socket, args);
			return { ok: true };
		}
	});
	return {
		service,
		mirrored,
		setTrackerAvailable: (available: boolean) => {
			trackerAvailable = available;
		}
	};
}

afterEach(() => {
	while (sockets.length > 0) {
		const socket = sockets.pop()!;
		try {
			if (tmuxBin) runTmux(socket, ['kill-server']);
		} catch {
			// Server may already be gone.
		}
	}
	while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe.skipIf(!tmuxBin)('CosExitReceiptService disposable tmux E2E', () => {
	it('verifies process-only failure, whole-tmux loss, intentional stop, supervisor restart, and Tracker unavailable', async () => {
		const fixture = makeFixture();
		const { socket, sessionName } = fixture;
		const { service, mirrored, setTrackerAvailable } = createFixtureService(fixture);
		const signal = new AbortController().signal;

		runTmux(socket, ['new-session', '-d', '-s', sessionName, 'sh', '-c', 'sleep 30']);
		runTmux(socket, ['set-option', '-t', sessionName, 'remain-on-exit', 'on']);
		expect(await service.tick(signal)).toBeNull();
		runTmux(socket, ['respawn-pane', '-k', '-t', sessionName, 'sh', '-c', 'exit 42']);
		await new Promise((r) => setTimeout(r, 150));
		const processReceipt = await service.tick(signal);
		expect(processReceipt).toMatchObject({
			failureMode: 'process_only',
			exitStatus: 42,
			classification: 'unexpected_disappearance',
			restart: { status: 'restarted' },
			mirror: { status: 'pending' }
		});
		expect(mirrored).toHaveLength(0);

		service.markIntentionalStop({ kind: 'stop', reason: 'planned maintenance' });
		runTmux(socket, ['kill-session', '-t', sessionName]);
		const stopReceipt = await service.tick(signal);
		expect(stopReceipt).toMatchObject({
			failureMode: 'whole_tmux_loss',
			classification: 'intentional_stop',
			restart: { status: 'not_attempted' }
		});

		runTmux(socket, ['new-session', '-d', '-s', sessionName, 'sleep', '30']);
		await service.tick(signal);
		runTmux(socket, ['kill-session', '-t', sessionName]);
		setTrackerAvailable(true);
		const lossReceipt = await service.tick(signal);
		expect(lossReceipt).toMatchObject({
			failureMode: 'whole_tmux_loss',
			classification: 'unexpected_disappearance',
			restart: { status: 'restarted' }
		});
		expect(service.listReceipts().every((r) => r.mirror.status === 'mirrored')).toBe(true);
		expect(mirrored).toHaveLength(3);
	});
});
