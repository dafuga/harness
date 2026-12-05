// @harness-uid u_fyf7e7kyi5
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import { runTrackerHostCommand } from '../tracker-host-process-adapter/trackerHostCommand';
import type { TrackerCloudLaunchConfig } from '../../../services/projects-sessions/tracker-native-runtime-service/nativeTrackerHostEffects.types';
import type {
	TrackerHostSession,
	TrackerHostStartReply,
	TrackerHostStartRequest
} from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import {
	isCloudRunnerAlive,
	pollCloudSessionAttach,
	readCloudExitCode
} from './trackerCloudAttach';
import { buildCloudSession, readCloudEvents } from './trackerCloudEvents';
import { cloudRunnerSource } from './trackerCloudRunnerSource';
import { trackerManagedToken } from './trackerManagedLaunchReceipt';
import type { TrackerCloudReceipt } from './trackerManagedHostLauncher.types';
import { reserveLaunchDirectory } from './trackerManagedPreparation';
import { trackerClaudeAuthProblem } from './trackerManagedProviderCommands';

const cloudReceiptSchema = z.strictObject({
	cloud: z.literal(true),
	node: z.string(),
	itemId: z.string().regex(/^[a-z0-9]{6,10}$/),
	runId: z.int().positive(),
	key: z.string(),
	token: z.string().regex(/^[a-f0-9]{64}$/),
	repo: z.string().min(1),
	claude: z.string().min(1),
	issuedAt: z.int().nonnegative()
});

export async function startCloudSession(
	{
		directory,
		trackerBin,
		claude,
		cloud,
		now
	}: {
		directory: string;
		trackerBin: string;
		claude: string;
		cloud?: TrackerCloudLaunchConfig;
		now: () => number;
	},
	input: TrackerHostStartRequest,
	signal: AbortSignal
): Promise<TrackerHostStartReply> {
	if (!('repo' in input) || input.selection.provider !== 'claude') return { status: 'rejected' };
	const token = trackerManagedToken(input.node, input.key);
	const attemptDir = join(directory, token);
	const env = await cloudEnvironment(trackerBin);
	if (!existsSync(attemptDir)) {
		const auth = await trackerClaudeAuthProblem(
			trackerBin,
			{ home: env.HOME, username: env.USER, argv: [claude] },
			signal
		);
		if (auth) return { status: 'rejected', reason: auth };
	}
	if (reserveLaunchDirectory(attemptDir)) {
		spawnCloudRunner({ attemptDir, token, claude, input, cloud, env, now });
	}
	const session = await waitForCloudStart(
		attemptDir,
		{ directory, node: input.node, key: input.key, trackerBin, now },
		signal
	);
	return session ? { status: 'started', session } : { status: 'pending' };
}

function spawnCloudRunner({
	attemptDir,
	token,
	claude,
	input,
	cloud,
	env,
	now
}: {
	attemptDir: string;
	token: string;
	claude: string;
	input: TrackerHostStartRequest & { repo: string };
	cloud?: TrackerCloudLaunchConfig;
	env: Record<string, string>;
	now: () => number;
}) {
	const receipt: TrackerCloudReceipt = {
		cloud: true,
		node: input.node,
		itemId: input.itemId,
		runId: input.runId,
		key: input.key,
		token,
		repo: input.repo,
		claude,
		issuedAt: Math.max(input.queuedAt, now())
	};
	writeFileSync(join(attemptDir, 'brief.md'), input.brief, { mode: 0o600, flag: 'wx' });
	writeFileSync(join(attemptDir, 'receipt.json'), JSON.stringify(receipt), {
		mode: 0o600,
		flag: 'wx'
	});
	const runner = join(attemptDir, 'cloud-runner.mjs');
	writeFileSync(runner, cloudRunnerSource, { mode: 0o600, flag: 'wx' });
	const child = spawn(
		process.execPath,
		[runner, attemptDir, token, claude, input.repo, ...cloudArguments(input, cloud)],
		{ cwd: input.repo, env, detached: true, stdio: 'ignore' }
	);
	child.unref();
}

function cloudArguments(
	input: TrackerHostStartRequest,
	cloud?: TrackerCloudLaunchConfig
): string[] {
	return [
		'--cloud',
		'--input-format',
		'stream-json',
		'--output-format',
		'stream-json',
		'--verbose',
		'--permission-mode',
		cloud?.permissionMode ?? 'dontAsk',
		'--model',
		input.selection.model,
		...(input.selection.intelligence ? ['--effort', input.selection.intelligence] : []),
		...(input.sessionName ? ['--name', input.sessionName] : []),
		...(cloud?.environment ? ['--environment', cloud.environment] : [])
	];
}

async function waitForCloudStart(
	attemptDir: string,
	options: { directory: string; node: string; key: string; trackerBin: string; now: () => number },
	signal: AbortSignal
): Promise<TrackerHostSession | undefined> {
	const deadline = Date.now() + 5000;
	while (Date.now() < deadline) {
		signal.throwIfAborted();
		if (existsSync(join(attemptDir, 'cloud-session.json')) || existsSync(join(attemptDir, 'exit')))
			break;
		await delay(40, undefined, { signal });
	}
	return inspectCloudSession(options, signal);
}

export function readCloudReceipt(attemptDir: string): TrackerCloudReceipt | undefined {
	const file = join(attemptDir, 'receipt.json');
	if (!existsSync(file)) return undefined;
	const parsed = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
	if (parsed.cloud !== true) return undefined;
	return cloudReceiptSchema.parse(parsed);
}

export async function inspectCloudSession(
	{
		directory,
		node,
		key,
		trackerBin,
		now
	}: { directory: string; node: string; key: string; trackerBin: string; now: () => number },
	signal: AbortSignal
): Promise<TrackerHostSession | undefined> {
	const attemptDir = join(directory, trackerManagedToken(node, key));
	const receipt = readCloudReceipt(attemptDir);
	if (receipt?.node !== node || receipt.key !== key) return undefined;
	if (!existsSync(join(attemptDir, 'started'))) return undefined;
	const exitCode = readCloudExitCode(attemptDir);
	const live = exitCode === undefined && isCloudRunnerAlive(attemptDir);
	let session = buildCloudSession(attemptDir, receipt, { live, exitCode, now: now() });
	if (!live && !session.cloudOutcome && session.cloudSessionId) {
		const env = await cloudEnvironment(trackerBin);
		await pollCloudSessionAttach(attemptDir, receipt, env, signal);
		session = buildCloudSession(attemptDir, receipt, { live: false, exitCode, now: now() });
	}
	return session;
}

export function readCloudUsage(directory: string, node: string, key: string) {
	const attemptDir = join(directory, trackerManagedToken(node, key));
	if (!readCloudReceipt(attemptDir)) return undefined;
	return readCloudEvents(attemptDir).usage;
}

async function cloudEnvironment(trackerBin: string): Promise<Record<string, string>> {
	const { code, stdout } = await runTrackerHostCommand(
		'/usr/bin/id',
		['-un'],
		AbortSignal.timeout(5000)
	);
	const user = code === 0 ? stdout.trim() : '';
	return {
		HOME: homedir(),
		...(user && { USER: user }),
		TERM: 'xterm-256color',
		PATH: `${trackerBin}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin`
	};
}
