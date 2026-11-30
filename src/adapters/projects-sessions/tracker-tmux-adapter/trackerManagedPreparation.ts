// @harness-uid u_bsvjwbzonk
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { TrackerWorkerClient } from '../../../services/projects-sessions/tracker-native-runtime-service/nativeTrackerHostEffects.types';
import type { TrackerHostStartRequest } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import { managedSessionName, trackerManagedToken } from './trackerManagedLaunchReceipt';
import { trustedCodexWorktree } from './trackerManagedProviderCommands';
import type {
	TrackerManagedCommand,
	TrackerManagedReceipt
} from './trackerManagedHostLauncher.types';
import type { TrackerManagedResume } from './trackerManagedResume.types';
import { managedBrief, workerScript } from './trackerManagedWorkerProcess';
import { trackerClaudeAquaSocket } from './trackerTmuxPane';
import { prepareTrackerWorkingDirectory } from './trackerManagedWorkingDirectory';
import { runTrackerHostCommand } from '../tracker-host-process-adapter/trackerHostCommand';
import { trackerGuestAuthFile, trackerWorkerClient } from './trackerWorkerClient';
import { resumedProviderCommand, trackerManagedResume } from './trackerManagedResume';
import type { TrackerCheckoutPlace, TrackerManagedPaths } from './trackerManagedPreparation.types';

/** Reserve the attempt directory, then write its checkout, brief, script and receipt. */
export function reserveLaunchDirectory(path: string): boolean {
	try {
		mkdirSync(path, { mode: 0o700 });
		return true;
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'EEXIST') return false;
		throw error;
	}
}

export async function prepareManagedLaunch(
	paths: TrackerManagedPaths,
	input: TrackerHostStartRequest,
	client: TrackerWorkerClient,
	signal: AbortSignal
) {
	const { directory, script, briefPath, command } = paths;
	const place = await attemptCheckout(directory, input, command.home, signal);
	if ('failure' in place) return place;
	const { worktree, resume } = place;
	const receipt = prepareLaunchReceipt(input);
	const detached = worktree === join(directory, 'worktree');
	if (!detached)
		writeFileSync(join(directory, 'working-directory'), worktree, { mode: 0o600, flag: 'wx' });
	recordProviderSession(directory, input, resume);
	const location = { cwd: worktree, detached, resumed: Boolean(resume) };
	const checkout = await checkoutInstructions(input, location, signal);
	writeFileSync(briefPath, managedBrief(input, checkout), { mode: 0o600, flag: 'wx' });
	writeFileSync(script, workerScript, { mode: 0o600, flag: 'wx' });
	writeFileSync(join(directory, 'receipt.json'), JSON.stringify(receipt), {
		mode: 0o600,
		flag: 'wx'
	});
	const launchCommand =
		receipt.checkCodexStartup && detached ? trustedCodexWorktree(command, worktree) : command;
	return {
		receipt,
		worktree,
		command: attemptCommand(launchCommand, input, { resume, briefPath }),
		clientPath: trackerWorkerClient(directory, client),
		guestAuthFile:
			input.backend === 'docker' ? trackerGuestAuthFile(directory, receipt, client) : undefined
	};
}

function prepareLaunchReceipt(input: TrackerHostStartRequest): TrackerManagedReceipt {
	const codex = input.backend === 'native' && input.selection.provider === 'codex';
	const claude = input.backend === 'native' && input.selection.provider === 'claude';
	const gemini = input.backend === 'native' && input.selection.provider === 'gemini';
	// Claude and agy sign in through the Keychain, which MB2's `claude` tmux server cannot read.
	const keychain = claude || gemini;
	return {
		node: input.node,
		key: input.key,
		itemId: input.itemId,
		runId: input.runId,
		token: trackerManagedToken(input.node, input.key),
		tmux: managedSessionName(input.itemId, input.runId),
		issuedAt: Date.now(),
		...(claude && { checkClaudeStartup: true }),
		...(codex && { checkCodexStartup: true }),
		...(gemini && { checkGeminiStartup: true }),
		...(keychain && input.node === 'harbor-mbp-2' && { socket: trackerClaudeAquaSocket })
	};
}

/** A crashed attempt's checkout when it can be resumed, otherwise a new one. */
async function attemptCheckout(
	directory: string,
	input: TrackerHostStartRequest,
	home: string,
	signal: AbortSignal
) {
	const resume = await trackerManagedResume(dirname(directory), input, home);
	const worktree =
		resume?.worktree ?? (await prepareTrackerWorkingDirectory(directory, input, signal));
	return typeof worktree === 'string' ? { worktree, resume } : worktree;
}

/** Codex ids cannot be derived, so a resumed attempt records the conversation it continues. */
function recordProviderSession(
	directory: string,
	{ selection }: TrackerHostStartRequest,
	resume: TrackerManagedResume | undefined
) {
	if (!resume || selection.provider === 'claude') return;
	writeFileSync(join(directory, 'provider-session'), resume.session, { mode: 0o600, flag: 'wx' });
}

function attemptCommand(
	command: TrackerManagedCommand,
	input: TrackerHostStartRequest,
	{ resume, briefPath }: { resume: TrackerManagedResume | undefined; briefPath: string }
) {
	return resume
		? resumedProviderCommand(command, input, { session: resume.session, briefPath })
		: command;
}

function checkoutLocation(
	input: TrackerHostStartRequest,
	{ cwd, detached, resumed }: TrackerCheckoutPlace
) {
	if (resumed)
		return `Tracker is resuming the crashed session in its checkout at ${cwd}. Keep its branch and uncommitted changes, and preserve other sessions’ changes.`;
	return detached && 'repo' in input
		? `The host created a private git worktree at ${cwd}, detached from the checkout at ${input.repo}. Create your branch in the task checkout with \`git switch -c <branch>\` and leave the source checkout to its owner.`
		: `This task runs in place at ${cwd}. Preserve other sessions’ changes.`;
}

async function checkoutInstructions(
	input: TrackerHostStartRequest,
	place: TrackerCheckoutPlace,
	signal: AbortSignal
) {
	const location = checkoutLocation(input, place);
	const { cwd } = place;
	if (!('repo' in input)) return location;
	// Ask Git to match the owner locally. Only config key names can reach stdout.
	const remote = await runTrackerHostCommand(
		'/usr/bin/git',
		[
			'-C',
			cwd,
			'config',
			'--local',
			'--name-only',
			'--get-regexp',
			'^remote\\..*\\.(url|pushurl)$',
			'[:/][Gg][Rr][Ee][Yy][Mm][Aa][Ss][Ss]/'
		],
		signal
	);
	return remote.code === 0
		? location + '\nThis repository has a Greymass remote. Open a PR only.'
		: location;
}
