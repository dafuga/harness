// @harness-uid u_4qnqing5cf
import type { Command } from 'commander';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { VaultBrokerClientAdapter } from '../../adapters/accounts-access/VaultBrokerClientAdapter';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import { VaultBrokerError } from '../../validators/accounts-access/VaultBrokerError';
import { VaultManagementValidator } from '../../validators/accounts-access/VaultManagementValidator';
import type { VaultManagementOperation } from '../../validators/accounts-access/VaultManagementValidator.types';

const operations = {
	requests: 'List pending and recent login requests.',
	request: 'Show a login request and its public session fingerprint.',
	cancel: 'Cancel a pending login request.',
	resend: 'Ask the original requester to retry an expired login request.',
	devices: 'List this broker computer and its enrolled approver devices.'
} as const;

/** Manage the Primary Mac Credential Broker through its authenticated Unix socket. */
export class VaultManagementCommand {
	private readonly validator = new VaultManagementValidator();

	register(program: Command): void {
		const existing = program.commands.find((command) => command.name() === 'vault');
		const vault = existing ?? program.command('vault');
		const managementHelp =
			'Manage Vault login requests and devices. Approval happens on the iPhone with Face ID.';
		vault.description([existing?.description(), managementHelp].filter(Boolean).join(' '));
		vault.option(
			'--socket <path>',
			'Broker Unix socket. Defaults to BROKER_SOCKET or ~/.credential-broker/client.sock.'
		);
		for (const [operation, help] of Object.entries(operations)) {
			this.registerOperation(vault, operation as VaultManagementOperation, help);
		}
	}

	private registerOperation(
		vault: Command,
		operation: VaultManagementOperation,
		help: string
	): void {
		const takesId = operation !== 'requests' && operation !== 'devices';
		const command = vault.command(operation + (takesId ? ' <id>' : '')).description(help);
		if (takesId) command.action((id: string) => this.run(vault, operation, id));
		else command.action(() => this.run(vault, operation));
	}

	private async run(
		vault: Command,
		operation: VaultManagementOperation,
		id?: string
	): Promise<void> {
		const socketPath =
			vault.opts<{ socket?: string }>().socket ??
			process.env.BROKER_SOCKET ??
			join(homedir(), '.credential-broker', 'client.sock');
		if (!isAbsolute(socketPath)) throw new ExpectedCliError('Use an absolute broker socket path.');
		const body = this.validator.request(id);
		const client = new VaultBrokerClientAdapter({ socketPath });
		const data = await client
			.call<unknown>('/v1/session/manage/' + operation, body)
			.catch((error: unknown) => {
				throw this.refusal(error, operation);
			});
		console.log(JSON.stringify(this.validator.response(operation, data), null, 2));
	}

	private refusal(error: unknown, operation: VaultManagementOperation): ExpectedCliError {
		const status = error instanceof VaultBrokerError ? error.status : 503;
		switch (status) {
			case 403:
				return new ExpectedCliError('Vault management requires access to the broker owner socket.');
			case 404:
				return new ExpectedCliError(
					'Request unavailable or the broker does not support Vault management.'
				);
			case 409:
				return new ExpectedCliError(
					operation === 'resend'
						? 'Resend unavailable. The request must be expired and its original requester must still be waiting.'
						: 'The request is no longer pending.'
				);
			default:
				return new ExpectedCliError(`Vault broker operation failed (HTTP ${status}).`);
		}
	}
}
