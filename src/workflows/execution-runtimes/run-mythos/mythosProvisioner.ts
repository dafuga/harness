// @harness-uid u_dtlhqsnx7r
// @harness-uid u_myrnprv01
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import type { MythosProvisionedKey } from '../../../services/execution-runtimes/MythosKeyRotationService.types';
import type { ProvisionerConfig } from './mythosProvisioner.types';

const exec = promisify(execFile);
const CHROME_9333_LABEL = 'com.daniel.automation-chrome';

export const DEFAULT_MYTHOS_CDP_URL = 'http://127.0.0.1:9333';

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
	const { stdout } = await exec('node', args, { timeout: 160_000 }).catch((error) => {
		const status = (error as { code?: number }).code;
		if (status === 74) {
			throw new ExpectedCliError(
				'Anthropic Console session expired; phone-tap re-auth on automation Chrome 9333 did not complete.'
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

/** Ensures Chrome 9333 LaunchAgent routes Claude/Anthropic domains fail-closed via CA VPN PAC. */
export async function ensureAutomationChromePacProxy(
	proxyUrl: string,
	home: string = homedir(),
	reloadLaunchd: boolean = process.platform === 'darwin'
): Promise<{ updated: boolean; plistPath: string }> {
	const plistPath = join(home, 'Library', 'LaunchAgents', `${CHROME_9333_LABEL}.plist`);
	if (!existsSync(plistPath)) return { updated: false, plistPath };
	const modPath = pathToFileURL(join(mythosDeployDir(), 'chrome-pac.mjs')).href;
	const { updateAutomationChromePlistContent } = (await import(modPath)) as {
		updateAutomationChromePlistContent: (
			xml: string,
			proxy: string
		) => { updated: boolean; content: string };
	};
	const { updated, content } = updateAutomationChromePlistContent(
		readFileSync(plistPath, 'utf8'),
		proxyUrl
	);
	if (!updated) return { updated: false, plistPath };
	writeFileSync(plistPath, content, { mode: 0o600 });
	if (reloadLaunchd) {
		await reloadLaunchAgent(plistPath);
	}
	return { updated: true, plistPath };
}

async function reloadLaunchAgent(plistPath: string): Promise<void> {
	const gui = `gui/${process.getuid?.() ?? 501}`;
	await exec('launchctl', ['bootout', `${gui}/${CHROME_9333_LABEL}`]).catch(() => undefined);
	for (let i = 0; i < 6; i++) {
		await delay(500);
		if (
			await exec('launchctl', ['bootstrap', gui, plistPath]).then(
				() => true,
				() => false
			)
		) {
			return;
		}
	}
	throw new ExpectedCliError(`Failed to reload ${CHROME_9333_LABEL} LaunchAgent with Mythos PAC.`);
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
