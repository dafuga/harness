import { Command } from 'commander';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, expect, test, vi } from 'vitest';
import { VaultSealAdapter } from '../../../src/adapters/accounts-access/VaultSealAdapter';
import { CredentialCommand } from '../../../src/commands/accounts-access/CredentialCommand';
import { VaultExecutorKeyRepository } from '../../../src/repositories/accounts-access/VaultExecutorKeyRepository';
import { serveCredentialBroker } from '../../../src/workflows/accounts-access/serveCredentialBroker';
import { agentRequest } from '../../support/credential-vault/broker';
import {
	assertInstalledBroker,
	assertPhoneIngress
} from '../../support/credential-vault/installedBrokerAssertions';
import { FakePhone } from '../../support/credential-vault/phone';
import { reviewed, syntheticRecipe } from '../../support/credential-vault/recipe';
import { createTempDirectory } from '../../support/temporary';
import { releaseHoldIn } from '../../support/releasedHold';

const root = await createTempDirectory('vault-cli-', '/tmp');
let fixtures = 0;
afterAll(() => rmSync(root, { recursive: true, force: true }));

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
	vi.restoreAllMocks();
	await Promise.all(closers.splice(0).map((close) => close()));
});

function files() {
	const directory = join(root, String(++fixtures));
	mkdirSync(directory);
	const recipe = syntheticRecipe();
	const { review, reviewers } = reviewed(recipe, Date.now() - 1_000);
	const write = (name: string, value: unknown) => {
		writeFileSync(join(directory, name), JSON.stringify(value));
		return join(directory, name);
	};
	return {
		directory,
		recipe: write('recipe.json', recipe),
		review: write('review.json', review),
		reviewers: write('reviewers.json', { reviewers })
	};
}

function trustFile(directory: string, phone: FakePhone): string {
	const trust = join(directory, 'trust.json');
	const devices = [
		{
			id: phone.deviceId,
			role: 'approver',
			signingKey: phone.signingKey,
			decisionKey: phone.decisionKey
		}
	];
	writeFileSync(trust, JSON.stringify({ devices }));
	return trust;
}

async function run(args: string[]): Promise<unknown> {
	const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
	const program = new Command().exitOverride();
	new CredentialCommand().register(program);
	await program.parseAsync(['node', 'harness', 'credential', ...args]);
	const printed = log.mock.calls.at(-1)?.[0];
	log.mockRestore();
	return JSON.parse(String(printed));
}

test('recipe digest and verify print the grouped digest the phone shows', async () => {
	const paths = files();
	const digest = (await run(['recipe', 'digest', paths.recipe])) as {
		digest: string;
		display: string;
	};
	expect(digest.display).toMatch(/^[0-9a-f]{4}( [0-9a-f]{4}){3}$/u);
	const verified = await run([
		'recipe',
		'verify',
		paths.recipe,
		'--review',
		paths.review,
		'--reviewers',
		paths.reviewers
	]);
	expect(verified).toMatchObject({ site: 'example-console', revision: 3, digest: digest.digest });
});

function requestArgs(
	paths: ReturnType<typeof files>,
	action: string,
	ready: string,
	socket: string
) {
	const runnerKey = new VaultSealAdapter().runnerKey().publicKey;
	return [
		'--socket',
		socket,
		'request',
		paths.recipe,
		action,
		'--review',
		paths.review,
		'--reviewers',
		paths.reviewers,
		'--item',
		'b9e3w0',
		'--session',
		'claude-b9e3w0',
		'--project',
		'harness',
		'--environment',
		'synthetic',
		'--host',
		'mb2',
		'--runner-key',
		runnerKey,
		'--reason',
		'Synthetic check.',
		'--ready',
		ready
	];
}

test('an action with an unready API token is blocked and never becomes a browser login', async () => {
	const paths = files();
	const result = await run(
		requestArgs(paths, 'read-usage', 'browser', join(paths.directory, 'none.sock'))
	);
	expect(result).toEqual({ status: 'blocked', reason: 'The api-token method is not ready.' });
});

test('the relay identity is made once and only its public half is printed', async () => {
	const { directory } = files();
	const make = () => run(['viewer-key', '--state', join(directory, 'state')]);
	const made = (await make()) as Record<string, string>;
	expect(Object.keys(made).sort()).toEqual(['credentialHash', 'hostId', 'hostKey']);
	expect(await make()).toEqual(made);
});

test('a browser action is filed with the broker for phone approval', async () => {
	const paths = files();
	const phone = new FakePhone();
	const trust = trustFile(paths.directory, phone);
	const socket = join(paths.directory, 's', 'broker.sock');
	const served = await serveCredentialBroker({
		socket,
		state: join(paths.directory, 'state'),
		trust,
		origin: 'https://vault.example.test'
	});
	closers.push(served.close);
	const result = await run(requestArgs(paths, 'read-roster', 'browser', socket));
	expect(result).toMatchObject({ status: 'requested', method: 'browser' });
	expect((result as { requestId: string }).requestId).toMatch(/^[0-9a-f]{32}$/u);
});

function protectedBrowserFixture() {
	const paths = files();
	new VaultExecutorKeyRepository(join(paths.directory, 'state')).create();
	const phone = new FakePhone();
	const socketPath = join(paths.directory, 's', 'broker.sock');
	const agentSocket = join(paths.directory, 'agent.sock');
	const origin = 'https://vault.example.test';
	const agentUid = process.getuid?.() === 65534 ? 65533 : 65534;
	const disposeForm = vi.fn(async () => undefined);
	return {
		phone,
		agentSocket,
		disposeForm,
		options: {
			socket: socketPath,
			state: join(paths.directory, 'state'),
			origin,
			trust: trustFile(paths.directory, phone),
			privateBrowserExecutor: {
				phonePort: 0,
				cleanup: {
					revokeInput: async () => undefined,
					disposeForm,
					verifyResult: async () => false
				},
				agent: {
					socketPath: agentSocket,
					agentUid,
					peerUid: () => agentUid,
					deviceId: phone.deviceId,
					reviewedRead: async () => 'safe result'
				},
				reviewedField: () => ({
					executor: 'synthetic-executor',
					origin: 'https://form.example.test',
					tabId: 'private-target',
					field: 'fixture-field',
					action: 'submit',
					recipeDigest: 'a'.repeat(64)
				}),
				submitField: async () => undefined
			}
		}
	};
}

test('protected broker startup shares one recovered browser with its agent socket', async (context) => {
	context.skip(process.getuid?.() === 0, 'The executor refuses to run as root.');
	const { phone, agentSocket, disposeForm, options } = protectedBrowserFixture();
	const cli = files();
	await assertInstalledBroker(
		cli.directory,
		phone,
		options.origin,
		trustFile(cli.directory, phone)
	);
	const { origin } = options;
	releaseHoldIn(options.state);
	const served = await serveCredentialBroker(options);
	closers.push(served.close);
	expect(disposeForm).toHaveBeenCalledTimes(1);
	expect(await agentRequest(agentSocket, '/read')).toEqual([200, { result: 'safe result' }]);
	const [status, receipt] = await agentRequest(agentSocket, '/private-entry');
	expect(status).toBe(202);
	expect(await agentRequest(agentSocket, '/read')).toEqual([409, { error: 'Read unavailable' }]);
	await assertPhoneIngress(served.phonePort, origin, phone, { ...receipt, field: 'fixture-field' });
	await served.close();
	await expect(fetch(`http://127.0.0.1:${served.phonePort}/`)).rejects.toThrow();
	await expect(agentRequest(agentSocket, '/read')).rejects.toMatchObject({ code: 'ENOENT' });
	expect(disposeForm).toHaveBeenCalledTimes(2);
}, 20_000);
