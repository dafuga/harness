// @harness-uid u_fyf7e7kyi5
import { createHash, randomUUID } from 'node:crypto';
import {
	closeSync,
	constants,
	fstatSync,
	openSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { runTrackerHostCommand } from '../tracker-host-process-adapter/trackerHostCommand';
import { providerStartupFailure } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunchSchema';
import type { TrackerHostSession } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import { managedProviderStartup } from './trackerManagedProviderStartup';
import type { TrackerClaudeStartupProbe } from './trackerClaudeStartupPhase.types';
import { trackerStartupCause } from './trackerStartupCause';
import { trackerClaudeAquaSocket } from './trackerTmuxPane';
import type {
	TrackerManagedPresence,
	TrackerManagedReceipt
} from './trackerManagedHostLauncher.types';

const receiptSchema = z.strictObject({
	node: z.string(),
	runId: z.int().positive(),
	itemId: z.string().regex(/^[a-z0-9]{6,10}$/),
	key: z.string(),
	token: z.string().regex(/^[a-f0-9]{64}$/),
	tmux: z.string().regex(/^auto-[a-z0-9]{6}-r[0-9]+$/),
	socket: z.literal(trackerClaudeAquaSocket).optional(),
	issuedAt: z.int().nonnegative(),
	checkClaudeStartup: z.literal(true).optional(),
	checkCodexStartup: z.literal(true).optional(),
	checkGeminiStartup: z.literal(true).optional()
});

export function trackerManagedToken(node: string, key: string): string {
	return createHash('sha256')
		.update(JSON.stringify([node, key]))
		.digest('hex');
}

export function checkTrackerManagedReceipt(
	directory: string,
	node: string,
	key: string
): TrackerManagedReceipt | undefined {
	const text = privateRecord(join(directory, 'receipt.json'));
	if (text === undefined) return undefined;
	const record = receiptSchema.parse(JSON.parse(text));
	if (record.node !== node || record.key !== key || record.token !== trackerManagedToken(node, key))
		throw new TypeError('Tracker attempt receipt does not match its reservation');
	return record;
}

/** Where one attempt runs: its own worktree unless it recorded that it runs in place. */
export function trackerManagedWorkingDirectory(directory: string, node: string, key: string) {
	const attempt = join(directory, trackerManagedToken(node, key));
	return privateRecord(join(attempt, 'working-directory')) ?? join(attempt, 'worktree');
}

/** The provider conversation an attempt recorded because its id cannot be derived. */
export function trackerProviderSessionRecord(attempt: string): string | undefined {
	return privateRecord(join(attempt, 'provider-session'));
}

export function trackerManagedEvidence(
	directory: string,
	receipt: TrackerManagedReceipt,
	presence: TrackerManagedPresence
): TrackerHostSession | undefined {
	const phase = privateRecord(join(directory, 'started'))?.trim();
	if (phase !== receipt.token) return undefined;
	const exitCode = managedExitCode(join(directory, 'exit'));
	if (presence === 'unknown' && exitCode === undefined) return undefined;
	let state: TrackerHostSession['state'] = 'exited';
	if (exitCode === undefined) state = presence === 'absent' ? 'lost' : 'live';
	const diagnostic = exitCode
		? trackerStartupCause(privateRecord(join(directory, 'startup-error')) ?? '')
		: undefined;
	return {
		...(diagnostic && { diagnostic }),
		itemId: receipt.itemId,
		key: receipt.key,
		id: receipt.token,
		tmux: receipt.tmux,
		startedAt: receipt.issuedAt,
		state,
		exitCode
	};
}

export function hasManagedStartupEvidence(directory: string): boolean {
	return ['started', 'started.tmp', 'exit', 'exit.tmp'].some(
		(name) => privateRecord(join(directory, name)) !== undefined
	);
}

function managedExitCode(path: string): number | undefined {
	const exit = privateRecord(path)?.trim();
	if (exit === undefined) return undefined;
	if (!/^\d{1,3}$/.test(exit) || Number(exit) > 255)
		throw new TypeError('Invalid Tracker worker exit receipt');
	return Number(exit);
}

function privateRecord(path: string): string | undefined {
	const fd = openTrackerReceipt(path);
	if (fd === undefined) return undefined;
	try {
		const stat = fstatSync(fd);
		if (
			!stat.isFile() ||
			stat.nlink !== 1 ||
			stat.uid !== process.getuid?.() ||
			(stat.mode & 0o077) !== 0 ||
			stat.size > 8192
		)
			throw new TypeError('Tracker launch receipt must be a private regular file');
		return readFileSync(fd, 'utf8');
	} finally {
		closeSync(fd);
	}
}

function openTrackerReceipt(path: string): number | undefined {
	try {
		return openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined;
		throw error;
	}
}

/** Keep the attempt queued until its provider reaches a usable pane. */
export async function confirmManagedProviderStartup(
	{
		path,
		receipt,
		tmux,
		socket,
		live
	}: {
		path: string;
		receipt: TrackerManagedReceipt;
		tmux: string;
		socket: string;
		live: boolean;
	},
	session: TrackerHostSession,
	signal: AbortSignal
): Promise<TrackerHostSession | undefined> {
	const probe = { tmux, socket, live: live && !session.exitCode, directory: path };
	const result = await providerStartupPhase(probe, receipt, session.exitCode, signal);
	if (!result) return undefined;
	if (result === 'ready') return session;
	if (live) await closeStartupPane(tmux, socket, receipt, signal);
	return { ...session, startupFailure: result };
}

async function providerStartupPhase(
	probe: TrackerClaudeStartupProbe,
	receipt: TrackerManagedReceipt,
	exitCode: number | undefined,
	signal: AbortSignal
) {
	const { provider, probe: readPhase } = managedProviderStartup(receipt);
	const marker = join(probe.directory, `${provider}-startup`);
	const recorded = privateRecord(marker);
	if (recorded === 'ready') return recorded;
	if (recorded) return providerStartupFailure.parse(recorded);
	// An immediate clean exit has no live pane to inspect.
	if (provider !== 'claude' && !probe.live && exitCode === 0) return 'ready';
	const result = await readPhase(probe, receipt, signal);
	if (result) writeProviderStartup(marker, result);
	return result;
}

function writeProviderStartup(path: string, phase: string): void {
	const temporary = `${path}.${randomUUID()}.tmp`;
	try {
		writeFileSync(temporary, phase, { mode: 0o600, flag: 'wx' });
		renameSync(temporary, path);
	} finally {
		rmSync(temporary, { force: true });
	}
}

async function closeStartupPane(
	tmux: string,
	socket: string,
	receipt: TrackerManagedReceipt,
	signal: AbortSignal
) {
	await runTrackerHostCommand(
		tmux,
		[
			'-L',
			socket,
			'if-shell',
			'-F',
			'-t',
			`=${receipt.tmux}:`,
			`#{==:#{HARNESS_TRACKER_ATTEMPT},${receipt.token}}`,
			`kill-session -t =${receipt.tmux}`
		],
		signal
	);
}

export function managedSessionName(itemId: string, runId: number): string {
	return `auto-${itemId.slice(0, 6)}-r${runId}`;
}
