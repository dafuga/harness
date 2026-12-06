// @harness-uid u_dtlhqsnx7r
// @harness-uid u_myrnprv01
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import type { MythosProvisionedKey } from '../../../services/execution-runtimes/MythosKeyRotationService.types';
import type { ProvisionerConfig } from './mythosProvisioner.types';

const exec = promisify(execFile);

/** Locates deploy/mythos directory from source or bundled CLI paths. */
export function mythosDeployDir(from: string = dirname(fileURLToPath(import.meta.url))): string {
	for (let dir = from; ; dir = dirname(dir)) {
		const candidate = join(dir, 'deploy', 'mythos');
		if (existsSync(join(candidate, 'Dockerfile'))) return candidate;
		if (dirname(dir) === dir) {
			throw new ExpectedCliError('Could not locate deploy/mythos directory.');
		}
	}
}

/** Runs script-only Console provisioning routed through the CA VPN proxy. */
export async function provisionConsoleKey(
	config: ProvisionerConfig,
	keyName: string
): Promise<MythosProvisionedKey> {
	const script = join(mythosDeployDir(), 'anthropic-console-key.mjs');
	const args = [script, '--mode', 'create', '--proxy', config.proxyUrl, '--key-name', keyName];
	if (config.cdpUrl) args.push('--cdp-url', config.cdpUrl);
	else args.push('--profile-dir', config.profileDir);
	const { stdout } = await exec('node', args, { timeout: 90_000 }).catch((error) => {
		const status = (error as { code?: number }).code;
		if (status === 74) {
			throw new ExpectedCliError(
				'Anthropic Console session expired; phone-approved Vault sign-in is needed.'
			);
		}
		throw new ExpectedCliError('Anthropic Console key creation failed.');
	});
	const parsed = JSON.parse(stdout.trim()) as { keyId?: string; secret?: string };
	if (!parsed.keyId || !parsed.secret) {
		throw new ExpectedCliError('Anthropic Console did not return a valid key receipt.');
	}
	return { keyId: parsed.keyId, secret: parsed.secret };
}

/** Revokes an old Anthropic key through the Console UI/session over the CA VPN proxy. */
export async function revokeOldKey(config: ProvisionerConfig, keyId: string): Promise<void> {
	const script = join(mythosDeployDir(), 'anthropic-console-key.mjs');
	const args = [script, '--mode', 'revoke', '--proxy', config.proxyUrl, '--revoke-id', keyId];
	if (config.cdpUrl) args.push('--cdp-url', config.cdpUrl);
	else args.push('--profile-dir', config.profileDir);
	await exec('node', args, { timeout: 60_000 }).catch(() => {
		throw new ExpectedCliError(`Failed to revoke previous Anthropic key ${keyId} in Console UI.`);
	});
}
