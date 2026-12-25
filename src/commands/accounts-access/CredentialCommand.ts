// @harness-uid u_ydbpwntlfp
import type { Command } from 'commander';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { VaultBrokerClientAdapter } from '../../adapters/accounts-access/VaultBrokerClientAdapter';
import { VaultSealAdapter } from '../../adapters/accounts-access/VaultSealAdapter';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import { VaultExecutorKeyRepository } from '../../repositories/accounts-access/VaultExecutorKeyRepository';
import { PrivateBrowserRelayRepository } from '../../repositories/execution-runtimes/PrivateBrowserRelayRepository';
import { viewerRelayFile } from '../../repositories/execution-runtimes/PrivateBrowserRelayRepository.types';
import { vaultPasswordAction } from '../../validators/accounts-access/VaultWireValidator';
import { runCredentialRequest } from '../../workflows/accounts-access/runCredentialRequest';
import { loadPrivateBrowserDriver } from '../../workflows/accounts-access/serve-credential-broker/loadPrivateBrowserDriver';
import { serveCredentialBroker } from '../../workflows/accounts-access/serveCredentialBroker';
import type { CredentialCommandOptions as Options } from './CredentialCommand.types';
import { CredentialRecipeCommand } from './CredentialRecipeCommand';

const print = (value: unknown) => console.log(JSON.stringify(value, null, 2));
const generationRunnerKey = (action: string): string => {
	if (action !== vaultPasswordAction)
		throw new ExpectedCliError('Specify --runner-key for login requests.');
	return new VaultSealAdapter().runnerKey().publicKey;
};
const runServe = async (socket: string, options: Options): Promise<void> => {
	const browser = await loadPrivateBrowserDriver(
		options.privateBrowserDriver,
		options.privateBrowserAgentUid,
		socket
	);
	try {
		const served = await serveCredentialBroker({
			socket,
			state: resolve(options.state ?? ''),
			trust: resolve(options.trust ?? ''),
			origin: options.origin ?? '',
			privateBrowserExecutor: browser?.executor,
			passwordConfig: options.passwordConfig ? resolve(options.passwordConfig) : undefined,
			onTeardown: print
		});
		const stopped = new Promise<void>((done) => process.once('SIGTERM', done));
		print({ listening: served.socket, viewerPort: served.viewerPort });
		await stopped;
		await served.close();
	} finally {
		browser?.release();
	}
};
const calls = {
	status: 'Read a request; the receipt comes from HARNESS_VAULT_RECEIPT.',
	cancel: 'Cancel a request; the receipt comes from HARNESS_VAULT_RECEIPT.',
	[vaultPasswordAction]:
		'Run one approved password request; the receipt comes from HARNESS_VAULT_RECEIPT.',
	attach: 'Get the one-time CDP endpoint of a lease.',
	finish: 'End a lease and print its teardown plan.'
} as const;
const fields = ['item', 'session', 'project', 'environment', 'host', 'reason'] as const;

/** Each makes its key once, on the executor, and prints only the public half. */
function registerKeys(credential: Command): void {
	credential
		.command('executor-key')
		.description('Make the protected browser executor key once and print its public half.')
		.requiredOption('--state <dir>', 'The executor private state directory.')
		.action((options: Options) => {
			const repository = new VaultExecutorKeyRepository(resolve(options.state ?? ''));
			print({ publicKey: repository.create() });
		});
	credential
		.command('viewer-key')
		.description('Make the protected browser relay identity once and print its public half.')
		.requiredOption('--state <dir>', 'The executor private state directory.')
		.action(async (options: Options) => {
			const path = resolve(options.state ?? '', viewerRelayFile);
			print(await (await PrivateBrowserRelayRepository.create(path)).registration());
		});
}

/** `harness credential`: the Credential Vault broker, requests and CDP leases. */
export class CredentialCommand {
	private readonly recipes = new CredentialRecipeCommand();
	private credential: Command | null = null;

	register(program: Command): void {
		const credential = program
			.command('credential')
			.description('Request Vault logins and generated passwords, and check site recipes.')
			.option('--socket <path>', 'Broker Unix socket; defaults to HARNESS_VAULT_SOCKET.');
		this.credential = credential;
		credential
			.command('serve')
			.description('Run the broker on its owner-only Unix socket.')
			.requiredOption('--state <dir>', 'Private state directory for the audit journal.')
			.requiredOption('--trust <file>', 'Enrolled phone devices JSON.')
			.requiredOption('--origin <url>', 'Approval origin the phones sign for.')
			.option('--private-browser-driver <file>', 'Absolute path to the reviewed browser driver.')
			.option('--private-browser-agent-uid <uid>', 'Kernel UID of the dedicated browser agent.')
			.option('--password-config <file>', 'Operator configuration for private password execution.')
			.action(async (options: Options) => this.serve(options));
		registerKeys(credential);
		this.registerRequest(credential);
		for (const [name, description] of Object.entries(calls)) {
			const command = credential.command(name + ' <id>').description(description);
			if (name === 'attach' || name === 'finish')
				command.requiredOption('--session <name>', 'Requesting session.');
			command.action(async (id: string, options: Options) =>
				print(await this.call(name, id, options))
			);
		}
		this.recipes.register(credential);
	}

	private registerRequest(credential: Command): void {
		const request = credential
			.command('request <recipe> <action>')
			.description('Preflight a reviewed recipe and file a request for phone approval.');
		this.recipes
			.options(request)
			.requiredOption('--item <id>', 'Tracker item the request serves.')
			.requiredOption('--session <name>', 'Requesting session name.')
			.requiredOption('--project <id>', 'Harness project id.')
			.requiredOption('--environment <id>', 'Environment id.')
			.requiredOption('--host <id>', 'Executor host id.')
			.option('--runner-key <key>', 'Login runner X25519 public key, base64url.')
			.requiredOption('--reason <text>', 'Why the session needs this login.')
			.option('--account <alias>', 'Expected recipe account alias.')
			.option('--ready <kinds>', 'Comma-separated method kinds that can run now.')
			.action((recipe: string, action: string, options: Options) =>
				this.submitRequest(recipe, action, options)
			);
	}

	private async submitRequest(recipe: string, action: string, options: Options): Promise<void> {
		const runnerKey = options.runnerKey ?? generationRunnerKey(action);
		const given = Object.fromEntries(fields.map((key) => [key, options[key] ?? ''])) as Record<
			(typeof fields)[number],
			string
		>;
		const ready = (options.ready ?? (action === vaultPasswordAction ? 'browser' : ''))
			.split(',')
			.filter(Boolean);
		const files = this.recipes.files(recipe, options);
		const socket = this.socket();
		print(
			await runCredentialRequest({
				...files,
				...given,
				runnerKey,
				action,
				account: options.account,
				ready,
				socket
			})
		);
	}

	private serve(options: Options): Promise<void> {
		return runServe(this.socket(), options);
	}

	private call(name: string, id: string, options: Options): Promise<unknown> {
		const client = new VaultBrokerClientAdapter({
			socketPath: this.socket(),
			timeoutMs: name === vaultPasswordAction ? 210_000 : undefined
		});
		if (name === 'attach' || name === 'finish') {
			return client.call('/v1/session/' + name, { lease: id, session: options.session });
		}
		const receipt = process.env.HARNESS_VAULT_RECEIPT;
		if (!receipt) throw new ExpectedCliError('Set HARNESS_VAULT_RECEIPT to the request receipt.');
		return client.call('/v1/session/' + name, { requestId: id, receipt });
	}

	private socket(): string {
		const given = this.credential?.opts<Options>().socket;
		return resolve(
			given ??
				process.env.HARNESS_VAULT_SOCKET ??
				join(homedir(), '.harness', 'vault', 'broker.sock')
		);
	}
}
