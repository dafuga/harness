// @harness-uid u_pzdivcmswk
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { MockVaultPasswordStoreAdapter } from '../../adapters/accounts-access/MockVaultPasswordStoreAdapter';
import { VaultCdpPasswordFillAdapter } from '../../adapters/accounts-access/VaultCdpPasswordFillAdapter';
import { VaultPasswordBrokerAdapter } from '../../adapters/accounts-access/VaultPasswordBrokerAdapter';
import type { VaultPasswordStorePort } from '../../adapters/accounts-access/VaultPasswordBrokerAdapter.types';
import { VaultPasswordAuditRepository } from '../../repositories/accounts-access/VaultPasswordAuditRepository';
import { VaultPasswordService } from '../../services/accounts-access/VaultPasswordService';
import type { VaultPasswordReceipt } from '../../services/accounts-access/VaultPasswordService.types';
import { assertVaultMockAllowed } from '../../utils/accounts-access/vaultPasswordPolicy';
import type {
	RunFillVaultPasswordOptions,
	RunNewVaultPasswordOptions,
	VaultPasswordRuntimeOptions
} from './runVaultPassword.types';

const DEFAULT_ORIGIN = 'https://cb-mac.novaylo.com';

/** Generates, stores and optionally fills a new password through Harness Vault without disclosing it. */
export async function runNewVaultPassword(
	options: RunNewVaultPasswordOptions
): Promise<VaultPasswordReceipt> {
	const service = buildService(options);
	const notify = options.onStatus ?? ((msg: string) => process.stderr.write(msg + '\n'));
	return service.createAndFill({
		site: options.site,
		account: options.account,
		service: options.service,
		length: options.length,
		symbols: options.symbols,
		exclude: options.exclude,
		fill: options.fill,
		confirmFill: options.confirmFill,
		autoConfirm: options.autoConfirm,
		browser: options.browser,
		target: options.target,
		update: options.update,
		item: options.item ?? options.env?.HARNESS_TRACKER_ITEM ?? process.env.HARNESS_TRACKER_ITEM,
		actor: options.actor ?? options.env?.USER ?? process.env.USER ?? 'harness-cli',
		signal: options.signal,
		onWaiting: (info) => {
			const tag = info.mock ? '[MOCK] ' : '';
			notify(
				`${tag}Vault store ${info.referenceId} waiting for approval for ${info.service} (${info.site}).`
			);
		}
	});
}

/** Retrieves an existing Vault password by handle and fills masked browser password field(s) over CDP. */
export async function runFillVaultPassword(
	options: RunFillVaultPasswordOptions
): Promise<VaultPasswordReceipt> {
	const service = buildService(options);
	const notify = options.onStatus ?? ((msg: string) => process.stderr.write(msg + '\n'));
	return service.fillExisting({
		handle: options.handle,
		site: options.site,
		account: options.account,
		service: options.service,
		action: options.action,
		fill: options.fill,
		confirmFill: options.confirmFill,
		browser: options.browser,
		target: options.target,
		item: options.item ?? options.env?.HARNESS_TRACKER_ITEM ?? process.env.HARNESS_TRACKER_ITEM,
		actor: options.actor ?? options.env?.USER ?? process.env.USER ?? 'harness-cli',
		reason: options.reason,
		signal: options.signal,
		onWaiting: (info) => {
			const tag = info.mock ? '[MOCK] ' : '';
			const fp = info.fingerprint ? ` SESSIONFP: ${info.fingerprint}` : '';
			notify(`${tag}Vault request ${info.referenceId} waiting for approval (${info.site}).${fp}`);
		}
	});
}

function buildService(options: VaultPasswordRuntimeOptions): VaultPasswordService {
	const env = options.env ?? process.env;
	const mock = Boolean(options.mock ?? env.HARNESS_VAULT_MOCK === '1');
	assertVaultMockAllowed(mock, env);
	const store = options.storeOverride ?? createStore(options, mock, env);
	const filler = options.fillerOverride ?? new VaultCdpPasswordFillAdapter();
	const auditDir = resolve(
		options.auditDir ?? env.HARNESS_VAULT_AUDIT_DIR ?? join(homedir(), '.harness', 'vault')
	);
	const audit = new VaultPasswordAuditRepository(auditDir);
	return new VaultPasswordService({ store, filler, audit });
}

function createStore(
	options: VaultPasswordRuntimeOptions,
	mock: boolean,
	env: Record<string, string | undefined>
): VaultPasswordStorePort {
	if (mock) {
		return new MockVaultPasswordStoreAdapter({
			storeFile: options.mockStore ?? env.HARNESS_VAULT_MOCK_STORE,
			failureMode: options.mockFailure,
			env
		});
	}
	return new VaultPasswordBrokerAdapter({
		socketPath: resolve(
			options.brokerSocket ??
				env.BROKER_SOCKET ??
				join(homedir(), '.credential-broker', 'client.sock')
		),
		origin: options.brokerOrigin ?? env.BROKER_ORIGIN ?? DEFAULT_ORIGIN,
		devicesFile: resolve(
			options.devicesFile ??
				env.BROKER_DEVICES ??
				join(homedir(), '.credential-broker', 'devices.json')
		)
	});
}
