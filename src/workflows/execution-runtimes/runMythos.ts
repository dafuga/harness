// @harness-uid u_twfh3ionfx
// @harness-uid u_myrnwf01m
import { join } from 'node:path';
import { MythosRunnerAdapter } from '../../adapters/execution-runtimes/MythosRunnerAdapter';
import {
	MYTHOS_KEY_MAX_AGE_DAYS,
	MYTHOS_MODEL,
	MYTHOS_ORG_ID,
	MYTHOS_WORKSPACE_ID,
	MythosSecretStoreAdapter
} from '../../adapters/execution-runtimes/MythosSecretStoreAdapter';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import { MythosKeyRotationService } from '../../services/execution-runtimes/MythosKeyRotationService';
import {
	DEFAULT_MYTHOS_CDP_URL,
	ensureAutomationChromePacProxy,
	mythosDeployDir,
	provisionConsoleKey,
	revokeOldKey
} from './run-mythos/mythosProvisioner';
import { manageMythosSchedule } from './run-mythos/mythosSchedule';
import type { MythosRunInput } from './runMythos.types';

/** Orchestrates `harness mythos` setup, status, isolated Claude Code execution, and key rotation. */
export async function runMythos(input: MythosRunInput): Promise<number> {
	const store = input.store ?? new MythosSecretStoreAdapter({ stateDir: input.stateDir });
	const runner = input.runner ?? new MythosRunnerAdapter();
	const handlers: Record<MythosRunInput['action'], () => Promise<number>> = {
		'store-key': () => storeKeyFromStdin(store, input),
		'store-nordvpn': () => storeNordVpnFromStdin(store, input),
		schedule: async () => {
			printResult(await manageMythosSchedule(input.scheduleOp, store.stateDir));
			return 0;
		},
		down: async () => {
			await runner.down();
			printResult({ stopped: true });
			return 0;
		},
		setup: () => setupRunner(store, runner, input),
		status: () => printStatus(store, runner),
		rotate: () => rotateKey(store, runner, input),
		run: () => executeClaude(store, runner, input)
	};
	return handlers[input.action]();
}

async function setupRunner(
	store: MythosSecretStoreAdapter,
	runner: MythosRunnerAdapter,
	input: MythosRunInput
): Promise<number> {
	const nordVpn = store.getNordVpnCredentials();
	if (!nordVpn) {
		throw new ExpectedCliError(
			'Store NordVPN credentials first with: harness mythos store-nordvpn'
		);
	}
	const status = await runner.setup({
		imageDir: mythosDeployDir(),
		nordVpn,
		downloadKbps: input.downloadKbps,
		diskImage: input.diskImage
	});
	if (!input.runner) {
		await ensureAutomationChromePacProxy(status.proxyUrl);
	}
	printResult(status);
	return 0;
}

async function printStatus(
	store: MythosSecretStoreAdapter,
	runner: MythosRunnerAdapter
): Promise<number> {
	const runnerStatus = await runner.status();
	const receipt = store.readReceipt();
	printResult({
		runner: runnerStatus,
		store: {
			hasApiKey: store.hasApiKey(),
			hasNordVpn: store.hasNordVpnCredentials(),
			receipt
		}
	});
	return 0;
}

async function rotateKey(
	store: MythosSecretStoreAdapter,
	runner: MythosRunnerAdapter,
	input: MythosRunInput
): Promise<number> {
	const status = await runner.status();
	const provConfig = {
		proxyUrl: status.proxyUrl,
		profileDir: input.profileDir ?? join(store.stateDir, 'console-profile'),
		cdpUrl: input.cdpUrl ?? (input.profileDir ? undefined : DEFAULT_MYTHOS_CDP_URL)
	};
	const service = new MythosKeyRotationService({
		store,
		verifyCanadaExit: () => runner.verifyCanadaExit(),
		provisionKey: ({ keyName }) => provisionConsoleKey(provConfig, keyName),
		verifyApiKey: (apiKey) => runner.verifyApiKey(apiKey),
		revokeKey: (oldId) => revokeOldKey(provConfig, oldId)
	});
	const result = await service.rotate({ force: input.force });
	printResult(result);
	return 0;
}

async function executeClaude(
	store: MythosSecretStoreAdapter,
	runner: MythosRunnerAdapter,
	input: MythosRunInput
): Promise<number> {
	const apiKey = store.getApiKey();
	if (!apiKey) {
		throw new ExpectedCliError('No Mythos API key in secret store. Run: harness mythos rotate');
	}
	const args = [...input.args];
	if (input.prompt) args.unshift('-p', input.prompt);
	return runner.runClaude({
		apiKey,
		model: input.model ?? MYTHOS_MODEL,
		args,
		cwd: input.cwd
	});
}

async function storeKeyFromStdin(
	store: MythosSecretStoreAdapter,
	input: MythosRunInput
): Promise<number> {
	const raw = (await (input.readStdin ?? readAllStdin)()).trim();
	if (!raw) throw new ExpectedCliError('Provide the key over stdin.');
	const keyHint = store.setApiKey(raw);
	const now = new Date();
	const expires = new Date(now.getTime() + MYTHOS_KEY_MAX_AGE_DAYS * 24 * 60 * 60 * 1000);
	const receipt = store.writeReceipt({
		workspaceId: MYTHOS_WORKSPACE_ID,
		orgId: MYTHOS_ORG_ID,
		keyId: input.keyId ?? `manual-${now.toISOString().slice(0, 10)}`,
		keyHint,
		createdAt: now.toISOString(),
		expiresAt: expires.toISOString()
	});
	printResult({ stored: 'api-key', receipt });
	return 0;
}

async function storeNordVpnFromStdin(
	store: MythosSecretStoreAdapter,
	input: MythosRunInput
): Promise<number> {
	const raw = (await (input.readStdin ?? readAllStdin)()).trim();
	if (!raw) throw new ExpectedCliError('Provide NordVPN JSON credentials over stdin.');
	store.setNordVpnCredentials(JSON.parse(raw));
	printResult({ stored: 'nordvpn', country: 'Canada' });
	return 0;
}

async function readAllStdin(): Promise<string> {
	const chunks: Buffer[] = [];
	for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
	return Buffer.concat(chunks).toString('utf8');
}

function printResult(value: unknown): void {
	console.log(JSON.stringify(value, null, 2));
}
