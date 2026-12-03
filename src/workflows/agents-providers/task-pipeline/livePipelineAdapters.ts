// @harness-uid u_3fygfwpspm
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { placeLiveHost } from './capacityGuard';
import {
	extractTokens,
	runClaudeOneShot,
	runLiveIntegrationReview,
	runLiveTriage
} from './claudeOneShot';
import { buildModulePrompt, capText } from './escalationPolicy';
import { PipelineError } from './PipelineError';
import { readLiveQuota } from './quotaGuard';
import type {
	ModuleExecutionInput,
	ModuleExecutionResult,
	ModuleVerificationResult,
	PipelineAdapters,
	PipelineModuleContract
} from './taskPipeline.types';
import { runTrackerModuleSession } from './trackerModuleRunner';

const execFileAsync = promisify(execFile);

export function createLivePipelineAdapters(
	root: string,
	runner: 'local' | 'tracker' = 'local'
): PipelineAdapters {
	const git = new GitAdapter(root);
	const worktreeBase = resolve(root, '.cache', 'harness', 'pipeline-worktrees');
	return {
		isMock: false,
		checkQuota: (provider) => readLiveQuota(provider, root),
		placeHost: (kind, excludeHosts) => placeLiveHost(kind, excludeHosts, root),
		runModule: (input, signal) =>
			runner === 'tracker'
				? runTrackerModuleSession(root, input, signal)
				: runLiveModule(git, worktreeBase, input, signal),
		verifyModule: (module, execution, signal) => verifyLiveModule(root, module, execution, signal),
		landModule: (module, execution, targetBranch) =>
			landLiveModule(git, module, execution, targetBranch),
		triageModule: (module, failures, signal) => runLiveTriage(root, module, failures, signal),
		reviewIntegration: (plan, landedCommits, signal) =>
			runLiveIntegrationReview(root, plan, landedCommits, signal),
		recordTrackerProgress: (trackerItem, message) => recordLiveNote(root, trackerItem, message)
	};
}

async function runLiveModule(
	git: GitAdapter,
	worktreeBase: string,
	input: ModuleExecutionInput,
	signal: AbortSignal
): Promise<ModuleExecutionResult> {
	await mkdir(worktreeBase, { recursive: true, mode: 0o700 });
	const worktree = join(worktreeBase, `${input.runId}-${input.module.id}-a${input.attemptNumber}`);
	await rm(worktree, { recursive: true, force: true });
	await git.run(['worktree', 'add', '--detach', worktree, input.baseBranch]);
	const started = Date.now();
	try {
		const raw = await runClaudeOneShot(
			worktree,
			input.rung.model,
			buildModulePrompt(input),
			signal
		);
		const tokens = extractTokens(raw);
		const commit = raw.is_error
			? undefined
			: await ensureModuleCommit(new GitAdapter(worktree), input.module);
		return {
			ok: !raw.is_error && Boolean(commit),
			commit,
			worktree,
			summary: capText(raw.result ?? `Completed ${input.module.id}`, 300),
			error: raw.is_error ? capText(raw.result ?? 'Claude returned error', 1500) : undefined,
			inputTokens: tokens.input,
			outputTokens: tokens.output,
			durationMs: raw.duration_ms ?? Date.now() - started
		};
	} catch (error) {
		return {
			ok: false,
			worktree,
			summary: `Module ${input.module.id} execution failed`,
			error: error instanceof Error ? capText(error.message, 1500) : 'Module execution failed',
			durationMs: Date.now() - started
		};
	}
}

async function verifyLiveModule(
	root: string,
	module: PipelineModuleContract,
	execution: ModuleExecutionResult,
	signal: AbortSignal
): Promise<ModuleVerificationResult> {
	const command = verificationLabel(module);
	const commit = execution.commit;
	if (!commit || !/^[a-f\d]{7,40}$/i.test(commit)) {
		return {
			passed: false,
			command: command ?? '',
			outputTail: 'Missing or invalid worker commit.'
		};
	}
	if (!command) {
		return { passed: false, command: '', outputTail: 'No verification declared in the contract.' };
	}
	const git = new GitAdapter(root);
	const worktree = await mkdtemp(join(tmpdir(), 'harness-module-proof-'));
	try {
		const exactCommit = await fetchModuleCommit(git, commit);
		await git.run(['worktree', 'add', '--detach', worktree, exactCommit]);
		const { stdout, stderr } = await executeVerification(module, worktree, signal);
		return { passed: true, command, outputTail: capText(`${stdout}\n${stderr}`.trim(), 1600) };
	} catch (error) {
		const err = error as { stdout?: string; stderr?: string; message?: string };
		const combined = `${err.stdout ?? ''}\n${err.stderr ?? ''}\n${err.message ?? ''}`.trim();
		return { passed: false, command, outputTail: capText(combined, 2000) };
	} finally {
		await git.run(['worktree', 'remove', '--force', worktree]).catch(() => undefined);
		await rm(worktree, { recursive: true, force: true });
	}
}

function verificationLabel(module: PipelineModuleContract): string | undefined {
	const command = module.verificationCommand?.trim();
	if (command) return command;
	return module.testFiles.length ? `bun x vitest run -- ${module.testFiles.join(' ')}` : undefined;
}

function executeVerification(module: PipelineModuleContract, cwd: string, signal: AbortSignal) {
	const options = { cwd, signal, timeout: 300_000, maxBuffer: 4 * 1024 * 1024 };
	if (module.verificationCommand?.trim()) {
		return execFileAsync('sh', ['-c', module.verificationCommand], options);
	}
	return execFileAsync('bun', ['x', 'vitest', 'run', '--', ...module.testFiles], options);
}

async function fetchModuleCommit(git: GitAdapter, commit: string): Promise<string> {
	const args = ['rev-parse', '--verify', `${commit}^{commit}`];
	try {
		return (await git.run(args)).trim();
	} catch {
		await git.run(['fetch', 'origin']);
		return (await git.run(args)).trim();
	}
}

async function landLiveModule(
	git: GitAdapter,
	module: PipelineModuleContract,
	execution: ModuleExecutionResult,
	targetBranch: string
): Promise<{ landedCommit: string }> {
	if (!execution.commit) throw new PipelineError(`Cannot land ${module.id}: missing commit SHA.`);
	const currentBranch = (await git.run(['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
	if (currentBranch !== targetBranch) await git.run(['checkout', targetBranch]);
	const hasCommit = await git
		.run(['cat-file', '-e', `${execution.commit}^{commit}`])
		.then(() => true)
		.catch(() => false);
	if (!hasCommit) await git.run(['fetch', 'origin']).catch(() => undefined);
	const alreadyMerged = await git
		.run(['merge-base', '--is-ancestor', execution.commit, 'HEAD'])
		.then(() => true)
		.catch(() => false);
	if (!alreadyMerged) await git.run(['cherry-pick', execution.commit]);
	const landedCommit = (await git.run(['rev-parse', 'HEAD'])).trim();
	if (execution.worktree) {
		await git.run(['worktree', 'remove', '--force', execution.worktree]).catch(() => undefined);
	}
	return { landedCommit };
}

async function ensureModuleCommit(
	wtGit: GitAdapter,
	module: PipelineModuleContract
): Promise<string | undefined> {
	if ((await wtGit.run(['status', '--porcelain'])).trim()) {
		await wtGit.run(['add', '-A']);
		await wtGit.run(['commit', '-m', `feat: implement ${module.id} ${module.title.slice(0, 40)}`]);
	}
	return (await wtGit.run(['rev-parse', 'HEAD'])).trim();
}

async function recordLiveNote(root: string, trackerItem: string, message: string): Promise<void> {
	try {
		await execFileAsync('tracker', ['note', trackerItem, message], { cwd: root, timeout: 15_000 });
	} catch {
		/* Progress note failure never aborts deterministic execution. */
	}
}
