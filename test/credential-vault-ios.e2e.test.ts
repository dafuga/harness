import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { beforeAll, expect, test } from 'vitest';
import { VaultDeviceRepository } from '../src/repositories/accounts-access/VaultDeviceRepository';
import { VaultExecutorKeyRepository } from '../src/repositories/accounts-access/VaultExecutorKeyRepository';
import { VaultBrokerService } from '../src/services/accounts-access/VaultBrokerService';
import { privateBrowserPhonePaths } from '../src/services/execution-runtimes/PrivateBrowserPhoneService';
import type { VaultQueueEntry } from '../src/services/accounts-access/VaultBrokerService.types';
import type {
	VaultApproval,
	VaultProof,
	VaultSessionRequest
} from '../src/validators/accounts-access/VaultWireValidator.types';
import {
	origin,
	privateBrowserExecutorFixture,
	sessionRequest,
	vaultBroker
} from './support/credential-vault/broker';
import type { SignedOffer } from './support/credential-vault/signedOffer.types';
import { compileNativePhone, nativePhone } from './support/credential-vault/nativePhone';
import { randomNonce } from './support/credential-vault/phone';
import type { NativeVaultTestRun } from './credential-vault-ios.e2e.test.types';

const deviceId = 'synthetic-native-iphone';
const refused = { error: 'Native Vault refused the request.' };
let binary: string;
beforeAll(() => {
	if (process.platform === 'darwin')
		binary = compileNativePhone(join(vaultBroker().state, 'phone'));
}, 185_000);

test.skipIf(process.platform !== 'darwin')(
	'Harness iOS signs the broker queue and decisions and seals to the checked runner',
	async () => {
		const fixture = vaultBroker();
		fixture.clock.now = Date.now();
		const phone = nativePhone(binary);
		try {
			const { signingKey, decisionKey } = await phone.read<{
				signingKey: string;
				decisionKey: string;
			}>();
			const now = () => fixture.clock.now;
			const devices = new VaultDeviceRepository(
				[{ id: deviceId, signingKey, decisionKey, role: 'approver' }],
				origin
			);
			const broker = new VaultBrokerService(devices, fixture.audit, now);
			const run = { fixture, phone, devices, broker };
			await verifyDecision(run, 'browser', 'password', { password: 'synthetic-ios-password' });
			await verifyDecision(run, 'api-token', 'token', { token: 'synthetic-ios-api-token' });
			await verifyDecision(run, 'oauth-device', 'grant', null);
			await verifyDecision(run, 'browser', 'deny', null);
			await verifyPrivateField(run, { id: deviceId, signingKey, decisionKey });
			await verifyPrivateField(run, { id: deviceId, signingKey, decisionKey }, [
				'fixture-account',
				'fixture-code',
				'fixture-challenge'
			]);
			await verifyDecision(run, 'browser', 'generate-password', null);
		} finally {
			await phone.close();
		}
	},
	30_000
);

test.skipIf(process.platform !== 'darwin')(
	'Harness iOS opens the standalone broker’s legacy add fixture and refuses changed envelopes',
	() => void execFileSync(binary, ['test/support/credential-vault/legacy-vault-add-vector.json'])
);

async function verifyDecision(
	run: NativeVaultTestRun,
	method: VaultSessionRequest['method'],
	decision: string,
	credential: Record<string, string> | null
): Promise<void> {
	const runner = run.fixture.seal.runnerKey();
	const uid = process.getuid!();
	const generated = decision === 'generate-password';
	const broker = generated
		? new VaultBrokerService(
				run.devices,
				run.fixture.audit,
				() => run.fixture.clock.now,
				() => async () => undefined
			)
		: run.broker;
	const ticket = broker.create(
		sessionRequest(runner, {
			method,
			...(generated && { action: 'generate-password', mode: 'write' })
		}),
		uid
	);
	const queue = await run.phone.write<VaultProof>(challenge(run));
	const request = broker.queue(queue).find((entry) => entry.requestId === ticket.requestId);
	if (!request) throw new Error('The native phone could not read the pending request.');
	expect(() => broker.queue(queue)).toThrow('invalid or expired');
	if (decision === 'password') await verifyNativeRefusals(run, request);
	const proof = await run.phone.write<VaultProof>({ ...challenge(run), request, decision });
	expect(broker.decide(proof)).toBe(decision === 'deny' ? 'denied' : 'approved');
	expect(() => broker.decide(proof)).toThrow('pending request');
	if (decision === 'deny') return;
	const delivered = { requestId: ticket.requestId, receipt: ticket.receipt };
	if (generated) {
		const payload = JSON.parse(Buffer.from(proof.payload, 'base64url').toString()) as VaultApproval;
		expect(payload).toMatchObject({
			sealed: null,
			project: request.project,
			environment: request.environment
		});
		await expect(broker.generatePassword(delivered, uid)).resolves.toBe('completed');
		return;
	}
	const { approval } = broker.claim(delivered, uid);
	verifyOpenedDecision(approval, delivered.requestId, runner, credential);
}

function verifyOpenedDecision(
	approval: VaultProof,
	requestId: string,
	runner: ReturnType<ReturnType<typeof vaultBroker>['seal']['runnerKey']>,
	credential: Record<string, string> | null
): void {
	const payload = JSON.parse(
		Buffer.from(approval.payload, 'base64url').toString()
	) as VaultApproval;
	if (payload.sealed) {
		const opened = runner.open(requestId, payload.sealed);
		try {
			expect(JSON.parse(opened.toString())).toEqual(credential);
		} finally {
			opened.fill(0);
		}
	} else {
		expect(credential).toBeNull();
	}
}

function challenge(run: NativeVaultTestRun) {
	return { origin, deviceId, ...run.devices.issue(deviceId) };
}

async function verifyNativeRefusals(
	run: NativeVaultTestRun,
	request: VaultQueueEntry
): Promise<void> {
	const wrongKey = { ...request, runnerPublicKey: run.fixture.seal.runnerKey().publicKey };
	const expired = { ...request, expiresAt: Date.now() - 1 };
	for (const bad of [wrongKey, expired]) {
		const result = await run.phone.write({ ...challenge(run), request: bad, decision: 'password' });
		expect(result).toEqual(refused);
	}
	const wrongMethod = await run.phone.write({ ...challenge(run), request, decision: 'token' });
	expect(wrongMethod).toEqual(refused);
}

async function verifyPrivateField(
	run: NativeVaultTestRun,
	device: { id: string; signingKey: string; decisionKey: string },
	fields?: string[]
) {
	const executor = await privateBrowserExecutorFixture(run.fixture.state, device, fields);
	const executorKey = new VaultExecutorKeyRepository(run.fixture.state).create();
	const { challenge, offer, submit } = privateBrowserPhonePaths;
	const proof = (path: string, nonce: string, payload: object) =>
		run.phone.write<VaultProof>({
			origin,
			deviceId,
			nonce,
			expiresAt: Date.now() + 20_000,
			privateRequest: { path, payload: Buffer.from(JSON.stringify(payload)).toString('base64url') }
		});
	const issue = async (path: string) => {
		const start = await proof(challenge, randomNonce(), { path, expiresAt: Date.now() + 20_000 });
		return executor.client.call<{ nonce: string; expiresAt: number }>(challenge, start);
	};
	try {
		const [status, receipt] = await executor.agent('/private-entry');
		expect(status).toBe(202);
		expect(await executor.agent('/read')).toEqual([409, { error: 'Read unavailable' }]);
		const polling = await proof(offer, (await issue(offer)).nonce, {});
		const signed = await executor.client.call<SignedOffer>(offer, polling);
		const privateOffer = signed.offer;
		expect(privateOffer).toMatchObject({
			...receipt,
			field: fields ? 'fixture-form' : 'fixture-code'
		});
		const submission = { origin, deviceId, ...(await issue(submit)) };
		const answer = (offerReply: SignedOffer) =>
			run.phone.write<VaultProof>({ ...submission, executorKey, offerReply });
		const bad = { ...privateOffer, runnerFingerprint: 'a'.repeat(64) };
		expect(await answer({ ...signed, offer: bad })).toEqual(refused);
		const sealed = await answer(signed);
		const payload = JSON.parse(Buffer.from(sealed.payload, 'base64url').toString('utf8'));
		expect(payload).not.toHaveProperty('runnerPublicKey');
		expect(payload).not.toHaveProperty('plaintext');
		expect(await executor.client.call(submit, sealed)).toEqual({ status: 'completed' });
		expect(await executor.client.call(submit, sealed)).toEqual({ status: 'unavailable' });
		expect(executor.disposed()).toBe(2);
		expect(await executor.agent('/status', 'GET')).toEqual([
			200,
			{ phase: 'ready', receipt: { requestId: privateOffer.requestId, outcome: 'completed' } }
		]);
		expect(await executor.agent('/read')).toEqual([200, { result: 'ordinary result' }]);
	} finally {
		await executor.close();
	}
}

test.skipIf(process.platform !== 'darwin')(
	'phone-only cards reject tampering and unrelated keys and cannot decode as login exports',
	() => void execFileSync(binary, ['verify-card'], { stdio: 'ignore' })
);

test.skipIf(process.platform !== 'darwin')(
	'profile unlock checks scope, runner and expiration before accessing key material',
	() => void execFileSync(binary, ['verify-profile'], { stdio: 'ignore' })
);
