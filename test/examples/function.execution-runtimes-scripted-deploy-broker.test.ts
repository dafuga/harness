import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { DeployBroker } from '../../src/core/execution-runtimes/scripted-deploy/broker';
import { runProcess } from '../../src/core/execution-runtimes/scripted-deploy/runProcess';

vi.mock('../../src/core/execution-runtimes/scripted-deploy/runProcess', () => ({
	runProcess: vi.fn()
}));

const run = vi.mocked(runProcess);
const UNIT = 'function.execution-runtimes-scripted-deploy-broker';
const OBS = {
	target: 'fake-staging',
	version: 'v1',
	source: 'a'.repeat(40),
	artifact: null,
	observedAt: 1,
	profile: { bindings: {}, secretNames: [], migrations: [], runtimes: {}, flags: {} }
};
const PROOF = {
	payload: {
		issuer: 'fake',
		kind: 'approval',
		scope: 'b'.repeat(64),
		issuedAt: 1,
		expiresAt: 2,
		reference: 'ref:1'
	},
	signature: 'A'.repeat(86)
};
const INSPECT_INVALID = 'Deployment broker returned invalid inspect evidence.';
const AUTHORIZE_INVALID = 'Deployment broker returned invalid authorize evidence.';
const RECONCILE_INVALID = 'Deployment broker returned invalid reconcile evidence.';

function broker() {
	return new DeployBroker(
		{ broker: '/fake/broker', tracker: '/fake/tracker' } as never,
		{ targets: { staging: { id: 'fake-staging' } } } as never
	);
}

function reply(output: string) {
	run.mockReset();
	run.mockResolvedValue(output);
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: 'DeployBroker',
			state,
			evidence: 'examples-cases',
			file: state + '.json'
		},
		cases
	);
}

test('inspect sends the configured target and parses the observation', async () => {
	reply(JSON.stringify(OBS));
	await expect(broker().inspect('fake', 'staging', 'm1')).resolves.toEqual(OBS);
	expect(run).toHaveBeenCalledWith('/fake/broker', ['inspect'], {
		stdin: { project: 'fake', environment: 'staging', manifest: 'm1', target: 'fake-staging' },
		description: 'Deployment broker inspect',
		timeout: 150_000
	});
	reply(JSON.stringify(OBS));
	await broker().inspect('fake', 'prod', 'm1');
	const prodOptions = run.mock.calls[0][2] as { stdin: { target?: string } };
	expect(prodOptions.stdin.target).toBeUndefined();
	record('inspect', [
		{
			name: 'staging inspect sends the configured target',
			input: { environment: 'staging' },
			output: OBS
		},
		{
			name: 'prod inspect sends no target',
			input: { environment: 'prod' },
			output: OBS
		}
	]);
});

test('invalid evidence is an ExpectedCliError', async () => {
	for (const output of ['nope', '{"extra":1}']) {
		reply(output);
		await expect(broker().inspect('fake', 'staging', 'm1')).rejects.toMatchObject({
			name: 'ExpectedCliError',
			message: INSPECT_INVALID
		});
	}
	reply('{}');
	await expect(broker().authorize({} as never)).rejects.toMatchObject({
		name: 'ExpectedCliError',
		message: AUTHORIZE_INVALID
	});
	record('invalid-evidence', [
		{ name: 'unparsable inspect output', input: 'nope', error: INSPECT_INVALID },
		{ name: 'off-schema inspect output', input: '{"extra":1}', error: INSPECT_INVALID },
		{ name: 'empty authorize evidence', input: '{}', error: AUTHORIZE_INVALID }
	]);
});

test('authorize and apply send the plan and parse proof and deployment', async () => {
	reply(JSON.stringify(PROOF));
	await expect(broker().authorize({ id: 'p' } as never)).resolves.toEqual(PROOF);
	expect(run).toHaveBeenCalledWith('/fake/broker', ['authorize'], {
		stdin: { plan: { id: 'p' } },
		description: 'Deployment broker authorize',
		timeout: 150_000
	});
	const deployment = { operation: 'op-1', observed: OBS };
	reply(JSON.stringify(deployment));
	await expect(broker().apply({ id: 'p' } as never, PROOF as never, null)).resolves.toEqual(
		deployment
	);
	expect(run).toHaveBeenCalledWith('/fake/broker', ['apply'], {
		stdin: { plan: { id: 'p' }, proof: PROOF, artifact: null },
		description: 'Deployment broker apply',
		timeout: 150_000
	});
	record('authorize-apply', [
		{ name: 'authorize returns the signed proof', input: 'authorize', output: PROOF },
		{ name: 'apply returns the deployment', input: 'apply', output: deployment }
	]);
});

test('reconcile accepts only the three status shapes', async () => {
	const applied = { status: 'applied', result: { operation: 'op-1', observed: OBS } };
	const accepted = [{ status: 'pending' }, { status: 'not-applied', observed: OBS }, applied];
	for (const output of accepted) {
		reply(JSON.stringify(output));
		await expect(broker().reconcile({} as never)).resolves.toEqual(output);
	}
	for (const output of [{ status: 'applied' }, { status: 'pending', extra: 1 }]) {
		reply(JSON.stringify(output));
		await expect(broker().reconcile({} as never)).rejects.toMatchObject({
			name: 'ExpectedCliError',
			message: RECONCILE_INVALID
		});
	}
	record('reconcile', [
		{ name: 'pending status passes', input: 'pending', output: { status: 'pending' } },
		{ name: 'applied without result is rejected', input: 'applied', error: RECONCILE_INVALID }
	]);
});

test('a process failure propagates unchanged', async () => {
	const err = new Error('boom');
	run.mockReset();
	run.mockRejectedValue(err);
	await expect(broker().reconcile({} as never)).rejects.toBe(err);
	record('process-error', [{ name: 'process failure', input: 'reconcile', error: 'boom' }]);
});

test('notes go to the tracker command', async () => {
	reply('');
	await expect(broker().note('item-1', 'done')).resolves.toBeUndefined();
	expect(run).toHaveBeenCalledWith('/fake/tracker', ['note', 'item-1', 'done'], {
		description: 'Tracker receipt recording'
	});
	record('note', [{ name: 'note recorded', input: ['item-1', 'done'], output: null }]);
});
