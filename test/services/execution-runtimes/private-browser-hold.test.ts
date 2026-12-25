import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { PrivateBrowserHoldRepository } from '../../../src/repositories/execution-runtimes/PrivateBrowserHoldRepository';
import { PrivateBrowserGateService } from '../../../src/services/execution-runtimes/PrivateBrowserGateService';
import { privateBrowserExecutorFixture } from '../../support/credential-vault/broker';
import { syntheticPhone } from '../../support/protectedChromeUnlock';
import { releaseHoldIn } from '../../support/releasedHold';
import { createTempDirectory } from '../../support/temporary';

const phone = 'paired-device';
const read = async () => 'reviewed result';

/** Each call is one executor process on the same state folder. */
async function start(path: string, passes = true) {
	const verifyResult = vi.fn(async () => passes);
	const cleanup = {
		revokeInput: async () => undefined,
		disposeForm: async () => undefined,
		verifyResult
	};
	const gate = new PrivateBrowserGateService(cleanup, new PrivateBrowserHoldRepository(path));
	expect(await gate.recover()).toBe(true);
	const control = async () => (await gate.request(phone))?.requestId ?? '';
	return { gate, verifyResult, control };
}

async function checkedState() {
	const state = await createTempDirectory('pb-hold-', '/tmp');
	return releaseHoldIn(state);
}

afterEach(() => vi.useRealTimers());

test('a restart while a person has control keeps the agent out until the page is checked', async () => {
	const path = await checkedState();
	const before = await start(path);
	expect(await before.gate.read(read)).toBe('reviewed result');
	await before.control();
	// The first process ends here without any cleanup.
	const after = await start(path);
	expect(after.gate.status()).toBe('verification-required');
	expect(await after.gate.read(read)).toBeUndefined();
	expect(after.verifyResult).not.toHaveBeenCalled();
	expect(await after.gate.finish(await after.control(), phone)).toBe(true);
	expect(await after.gate.read(read)).toBe('reviewed result');
	const later = await start(path);
	expect(later.gate.status()).toBe('ready');
});

test('a failed check, a dropped connection and a clean shutdown stay held after a restart', async () => {
	const path = await checkedState();
	const failed = await start(path, false);
	expect(await failed.gate.finish(await failed.control(), phone)).toBe(false);
	expect((await start(path)).gate.status()).toBe('verification-required');

	releaseHoldIn(join(path, '..'));
	const dropped = await start(path);
	await dropped.gate.drop(await dropped.control(), phone);
	expect((await start(path)).gate.status()).toBe('verification-required');

	releaseHoldIn(join(path, '..'));
	const stopped = await start(path);
	await stopped.control();
	await stopped.gate.close();
	expect((await start(path)).gate.status()).toBe('verification-required');
});

test.each([
	['missing', (path: string) => rmSync(path)],
	['altered', (path: string) => writeFileSync(path, 'released')],
	['too long', (path: string) => writeFileSync(path, 'released\n'.repeat(9))],
	['open to others', (path: string) => chmodSync(path, 0o644)],
	['not a file', (path: string) => (rmSync(path), mkdirSync(path))]
])('a stored answer that is %s counts as held', async (_kind, spoil) => {
	const path = await checkedState();
	expect((await start(path)).gate.status()).toBe('ready');
	spoil(path);
	expect((await start(path)).gate.status()).toBe('verification-required');
});

test('nobody gets control when the hold cannot be stored', async () => {
	const path = await checkedState();
	const { gate } = await start(path);
	rmSync(join(path, '..'), { recursive: true });
	writeFileSync(join(path, '..'), 'the state folder is gone');
	expect(await gate.request(phone)).toBeUndefined();
	expect(gate.status()).toBe('verification-required');
});

test('the file holds one word and nothing about the page', async () => {
	const path = await checkedState();
	expect(readFileSync(path, 'utf8')).toBe('released\n');
	const { gate, control } = await start(path);
	const id = await control();
	expect(readFileSync(path, 'utf8')).toBe('held\n');
	await gate.finish(id, phone);
	expect(readFileSync(path, 'utf8')).toBe('released\n');
});

test('the real executor starts held in a new folder and after a restart', async () => {
	const state = await createTempDirectory('pb-hold-', '/tmp');
	const path = join(state, 'private-browser-hold');
	const device = syntheticPhone().device;
	const open = await privateBrowserExecutorFixture(state, device);
	expect((await open.agent('/read'))[0]).toBe(200);
	expect((await open.agent('/private-entry'))[0]).toBe(202);
	expect(readFileSync(path, 'utf8')).toBe('held\n');
	await open.close();
	for (const missing of [false, true]) {
		if (missing) rmSync(path);
		const again = await privateBrowserExecutorFixture(state, device, undefined, {
			origin: 'https://broker.test',
			keepHold: true
		});
		expect((await again.agent('/status', 'GET'))[1]).toMatchObject({
			phase: 'verification-required'
		});
		expect((await again.agent('/read'))[0]).toBe(409);
		await again.close();
		expect(existsSync(path)).toBe(!missing);
	}
});
