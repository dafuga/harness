import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { vaultExecutorHost } from '../../src/utils/accounts-access/vaultExecutorHost';
import type { VaultHostProbe } from '../../src/utils/accounts-access/vaultExecutorHost.types';

test("Admits a separate OS user out of the agent's reach", () => {
	const input: VaultHostProbe = {
		host: 'mac',
		isolation: 'os-user',
		sharedSudoHost: false,
		agent: {
			uid: 501,
			groups: ['staff'],
			sudo: false,
			dockerSocket: false,
			executorHomeWritable: false
		},
		executor: { uid: 502 },
		chromiumSandbox: true
	};
	const output = vaultExecutorHost(input);
	expect(output).toEqual({ eligible: true, host: 'mac', isolation: 'os-user' });
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-executor-host',
			symbol: 'vaultExecutorHost',
			state: 'admits-a-separate-os-user-out-of-agent-reach',
			evidence: 'examples-cases',
			file: 'admits-a-separate-os-user-out-of-agent-reach.json'
		},
		[{ name: 'separate OS user beyond the agent reach', input, output }]
	);
});

test('Refuses an OS user on a shared sudo host', () => {
	const input: VaultHostProbe = {
		host: 'box',
		isolation: 'os-user',
		sharedSudoHost: true,
		agent: {
			uid: 501,
			groups: ['staff'],
			sudo: true,
			dockerSocket: false,
			executorHomeWritable: false
		},
		executor: { uid: 502 },
		chromiumSandbox: true
	};
	const output = vaultExecutorHost(input);
	expect(output).toEqual({
		eligible: false,
		host: 'box',
		reasons: [
			'Every bot has passwordless sudo here; only a VM executor is allowed.',
			'The agent can use sudo and control the executor.'
		]
	});
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-executor-host',
			symbol: 'vaultExecutorHost',
			state: 'refuses-an-os-user-on-a-shared-sudo-host',
			evidence: 'examples-cases',
			file: 'refuses-an-os-user-on-a-shared-sudo-host.json'
		},
		[{ name: 'OS user on shared passwordless sudo host', input, output }]
	);
});

test('Refuses a VM reachable through Docker with a failed sandbox', () => {
	const input: VaultHostProbe = {
		host: 'vm-host',
		isolation: 'vm',
		sharedSudoHost: false,
		agent: {
			uid: 501,
			groups: ['docker', 'staff'],
			sudo: false,
			dockerSocket: false,
			executorHomeWritable: false
		},
		executor: null,
		chromiumSandbox: false
	};
	const output = vaultExecutorHost(input);
	expect(output).toEqual({
		eligible: false,
		host: 'vm-host',
		reasons: [
			'The agent is in privileged groups: docker.',
			'The Chromium sandbox preflight failed.'
		]
	});
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-executor-host',
			symbol: 'vaultExecutorHost',
			state: 'refuses-a-vm-reachable-through-docker-and-failed-sandbox',
			evidence: 'examples-cases',
			file: 'refuses-a-vm-reachable-through-docker-and-failed-sandbox.json'
		},
		[{ name: 'VM with Docker group access and failed sandbox preflight', input, output }]
	);
});

test('Refuses a host with no isolation', () => {
	const input: VaultHostProbe = {
		host: 'local',
		isolation: 'none',
		sharedSudoHost: false,
		agent: {
			uid: 501,
			groups: ['staff'],
			sudo: false,
			dockerSocket: false,
			executorHomeWritable: false
		},
		executor: null,
		chromiumSandbox: true
	};
	const output = vaultExecutorHost(input);
	expect(output).toEqual({
		eligible: false,
		host: 'local',
		reasons: ['The executor shares the agent OS user.', 'The executor needs its own OS user.']
	});
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-executor-host',
			symbol: 'vaultExecutorHost',
			state: 'refuses-no-isolation',
			evidence: 'examples-cases',
			file: 'refuses-no-isolation.json'
		},
		[{ name: 'host sharing the agent OS user', input, output }]
	);
});
