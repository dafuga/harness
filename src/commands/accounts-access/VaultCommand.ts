// @harness-uid u_tidumdi3fu
import type { Command } from 'commander';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import {
	runFillVaultPassword,
	runNewVaultPassword
} from '../../workflows/accounts-access/runVaultPassword';
import type { VaultFillPasswordCliOptions, VaultNewPasswordCliOptions } from './VaultCommand.types';

/** `harness vault`: generate, store and script-fill passwords without exposing secrets to models. */
export class VaultCommand {
	register(program: Command): void {
		const vault = program
			.command('vault')
			.description('Generate, store and fill passwords in Harness Vault without disclosing them.');
		this.registerNewPassword(vault);
		this.registerFillPassword(vault);
	}

	private registerNewPassword(vault: Command): void {
		const cmd = vault
			.command('new-password')
			.description(
				'Generate a strong password, store it in Harness Vault, and optionally fill it via CDP.'
			)
			.requiredOption('--site <domain>', 'Target website domain (e.g. x.com).')
			.requiredOption('--account <id>', 'Account identifier (e.g. email or username).')
			.option('--service <id>', 'Optional Vault service ID override.')
			.option('--length <n>', 'Password length (8-128).')
			.option('--symbols', 'Include symbols in generated password.')
			.option('--no-symbols', 'Exclude symbols from generated password.')
			.option('--exclude <chars>', 'Characters to exclude from generated password.')
			.option(
				'--fill <selector|focused>',
				'Fill masked password field(s) matching selector or "focused".'
			)
			.option('--confirm-fill <selector>', 'Explicit CSS selector for confirm-password field.')
			.option(
				'--no-auto-confirm',
				'Do not auto-fill a second empty password input when using --fill focused.'
			)
			.option(
				'--browser <cdp-endpoint>',
				'CDP HTTP or WebSocket endpoint (e.g. http://127.0.0.1:9333).'
			)
			.option('--target <id-or-url>', 'Disambiguate tab when multiple tabs match --site.')
			.option('--update', 'Update an existing Vault entry instead of creating a new one.');
		addSharedVaultOptions(cmd).action(async (options: VaultNewPasswordCliOptions) => {
			printReceipt(await runNewVaultPassword(toNewPasswordOptions(options)));
		});
	}

	private registerFillPassword(vault: Command): void {
		const cmd = vault
			.command('fill-password')
			.description(
				'Retrieve an existing Vault password by handle and fill masked field(s) via CDP.'
			)
			.option('--handle <vault://site/account>', 'Canonical Vault handle.')
			.option('--site <domain>', 'Target website domain (alternative to --handle).')
			.option('--account <id>', 'Account identifier (alternative to --handle).')
			.option('--service <id>', 'Optional Vault service ID override.')
			.option('--action <name>', 'Broker policy action name.', 'chrome-fill')
			.option(
				'--fill <selector|focused>',
				'Fill masked password field(s) matching selector or "focused".',
				'focused'
			)
			.option('--confirm-fill <selector>', 'Explicit CSS selector for confirm-password field.')
			.requiredOption(
				'--browser <cdp-endpoint>',
				'CDP HTTP or WebSocket endpoint (e.g. http://127.0.0.1:9333).'
			)
			.option('--target <id-or-url>', 'Disambiguate tab when multiple tabs match the site.')
			.option('--reason <text>', 'Reason shown on the phone approval prompt.');
		addSharedVaultOptions(cmd).action(async (options: VaultFillPasswordCliOptions) => {
			printReceipt(await runFillVaultPassword(toFillPasswordOptions(options)));
		});
	}
}

function printReceipt(value: unknown): void {
	console.log(JSON.stringify(value, null, 2));
}

function addSharedVaultOptions(cmd: Command): Command {
	return cmd
		.option('--item <id>', 'Tracker item ID recorded in the audit log.')
		.option('--actor <label>', 'Caller or session label recorded in the audit log.')
		.option('--audit-dir <dir>', 'Directory for owner-only password-audit.jsonl.')
		.option('--broker-socket <path>', 'Credential broker Unix socket path.')
		.option('--broker-origin <url>', 'Credential broker approval origin.')
		.option('--devices <file>', 'Pinned approver devices JSON file.')
		.option('--mock', 'Use deterministic mock Vault store (forbidden in production).')
		.option('--mock-store <file>', 'Optional file backing the mock Vault store.');
}

function toNewPasswordOptions(options: VaultNewPasswordCliOptions) {
	return {
		...sharedOptions(options),
		site: options.site,
		account: options.account,
		service: options.service,
		length: parseOptionalInt(options.length, '--length'),
		symbols: options.symbols,
		exclude: options.exclude,
		fill: options.fill,
		confirmFill: options.confirmFill,
		autoConfirm: options.autoConfirm,
		browser: options.browser,
		target: options.target,
		update: options.update
	};
}

function toFillPasswordOptions(options: VaultFillPasswordCliOptions) {
	return {
		...sharedOptions(options),
		handle: options.handle,
		site: options.site,
		account: options.account,
		service: options.service,
		action: options.action,
		fill: options.fill,
		confirmFill: options.confirmFill,
		browser: options.browser,
		target: options.target,
		reason: options.reason
	};
}

function sharedOptions(options: VaultNewPasswordCliOptions | VaultFillPasswordCliOptions) {
	return {
		item: options.item,
		actor: options.actor,
		auditDir: options.auditDir,
		brokerSocket: options.brokerSocket,
		brokerOrigin: options.brokerOrigin,
		devicesFile: options.devices,
		mock: options.mock,
		mockStore: options.mockStore
	};
}

function parseOptionalInt(value: string | undefined, flag: string): number | undefined {
	if (value === undefined) return undefined;
	if (!/^\d+$/u.test(value)) {
		throw new ExpectedCliError(`${flag} must be a positive integer.`);
	}
	return Number(value);
}
