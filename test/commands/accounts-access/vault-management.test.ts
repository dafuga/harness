import { once } from 'node:events';
import { rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { Command } from 'commander';
import { VaultManagementCommand } from '../../../src/commands/accounts-access/VaultManagementCommand';
import { afterEach, expect, test, vi } from 'vitest';
import { buildProgram } from '../../../src/cli/program';
import { createTempDirectory } from '../../support/temporary';

const id = 'a'.repeat(32);
const metadata = {
	requestId: id,
	itemId: 'abc123',
	service: 'github',
	action: 'sign-in',
	computer: 'fixture-mac',
	sentAt: 1_000,
	expiresAt: 2_000,
	status: 'pending',
	sessionKeyFingerprint: 'b'.repeat(64)
};
const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
	vi.restoreAllMocks();
	for (const close of cleanup.splice(0).reverse()) await close();
});

async function fixture() {
	const directory = await createTempDirectory('vault-manage-', '/tmp');
	cleanup.push(async () => rmSync(directory, { recursive: true, force: true }));
	const requests: { url: string | undefined; body: unknown }[] = [];
	const server = createServer((request, response) => {
		let text = '';
		request.setEncoding('utf8');
		request.on('data', (chunk: string) => {
			text += chunk;
		});
		request.once('end', () => {
			requests.push({ url: request.url, body: JSON.parse(text) });
			const replies: Record<string, unknown> = {
				requests: { requests: [{ ...metadata, receipt: 'private-fixture' }] },
				request: metadata,
				cancel: { requestId: id, status: 'canceled' },
				resend: { requestId: id, status: 'retry-requested' },
				devices: { computers: [{ name: 'fixture-mac', status: 'connected' }], approvers: [] }
			};
			const operation = request.url?.split('/').at(-1) ?? '';
			response.statusCode = operation in replies ? 200 : 409;
			response.end(JSON.stringify(replies[operation] ?? { error: 'private-broker-error' }));
		});
	});
	const socket = join(directory, 'fixture.sock');
	server.listen(socket);
	cleanup.push(() => new Promise<void>((resolve) => server.close(() => resolve())));
	await once(server, 'listening');
	return { socket, requests };
}

test('Vault commands use the broker Unix socket and print only management metadata', async () => {
	const { socket, requests } = await fixture();
	const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
	const operations = [['requests'], ['request', id], ['cancel', id], ['resend', id], ['devices']];
	for (const args of operations) {
		await buildProgram().parseAsync(['vault', '--socket', socket, ...args], { from: 'user' });
	}
	expect(requests).toEqual(
		operations.map(([operation, requestId]) => ({
			url: `/v1/session/manage/${operation}`,
			body: requestId === undefined ? {} : { requestId }
		}))
	);
	const output = log.mock.calls.map(([text]) => JSON.parse(String(text)));
	expect(output).toEqual([
		{ requests: [metadata] },
		metadata,
		{ requestId: id, status: 'canceled' },
		{ requestId: id, status: 'retry-requested' },
		{ computers: [{ name: 'fixture-mac', status: 'connected' }], approvers: [] }
	]);
});

test('Vault help keeps approval on the phone and malformed IDs never reach the socket', async () => {
	const { socket, requests } = await fixture();
	const program = buildProgram();
	const vault = program.commands.find((command) => command.name() === 'vault');
	expect(vault?.helpInformation().replace(/\s+/gu, ' ')).toContain(
		'Approval happens on the iPhone with Face ID'
	);
	expect(vault?.commands.map((command) => command.name())).toEqual([
		'new-password',
		'fill-password',
		'requests',
		'request',
		'cancel',
		'resend',
		'devices'
	]);
	await expect(
		program.parseAsync(['vault', '--socket', socket, 'cancel', 'abcd'], { from: 'user' })
	).rejects.toThrow('Use the full Vault request ID.');
	expect(requests).toEqual([]);
});

test('management shares the Vault namespace with existing password commands', () => {
	const program = new Command();
	program.command('vault').command('fill-password');
	new VaultManagementCommand().register(program);
	const vault = program.commands.filter((command) => command.name() === 'vault');
	expect(vault).toHaveLength(1);
	expect(vault[0]?.commands.map((command) => command.name())).toEqual([
		'fill-password',
		'requests',
		'request',
		'cancel',
		'resend',
		'devices'
	]);
});
