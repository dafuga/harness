import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { expect, test } from 'vitest';
import { ProcessIdentityAdapter } from '../../../src/services/agents-providers/agent-activity-service/ProcessIdentityAdapter';
import { HostAdmissionReadings } from '../../../src/services/execution-runtimes/host-concurrency-service/HostAdmissionReadings';
import { sampleHostAdmission } from '../../../src/services/execution-runtimes/host-concurrency-service/sampleHostAdmission';

async function exitedPid(): Promise<number> {
	const child = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
	await once(child, 'exit');
	return child.pid ?? 0;
}

test('server admission readings hold starts until read, then match the blocking worker readings', async () => {
	const readings = new HostAdmissionReadings();
	expect(readings.sample()).toMatchObject({ availableMB: 0, pressure: 'unknown', swapMB: null });
	expect(readings.identity.find(process.pid)).toEqual({ exists: undefined, startedAt: null });

	const gone = await exitedPid();
	await readings.refresh([process.pid, gone]);

	expect(readings.identity.find(process.pid)).toEqual(
		new ProcessIdentityAdapter().find(process.pid)
	);
	expect(readings.identity.find(process.pid).startedAt).toBeTruthy();
	expect(readings.identity.find(gone).exists).toBe(false);
	expect(readings.identity.find(process.ppid)).toEqual({ exists: undefined, startedAt: null });
	const blocking = sampleHostAdmission();
	expect(readings.sample().cores).toBe(blocking.cores);
	expect(readings.sample().pressure).toBe(blocking.pressure);
	expect(readings.sample().swapMB === null).toBe(blocking.swapMB === null);
	expect(readings.sample().totalMB).toBe(blocking.totalMB);
});
