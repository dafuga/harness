import { execFile } from 'node:child_process';
import { mkdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { placeLiveHost } from './capacityGuard';
import {
	buildIntegrationReviewPrompt,
	buildModulePrompt,
	buildTriagePrompt,
	capText
} from './escalationPolicy';
import { readLiveQuota } from './quotaGuard';
import type {
	ClaudeJsonOutput,
	IntegrationReviewResult,
	ModuleExecutionInput,
	ModuleExecutionResult,
	ModuleVerificationResult,
	PipelineAdapters,
	PipelineModuleContract,
	PipelinePlan,
	TriageDecision
} from './taskPipeline.types';

const execFileAsync = promisify(execFile);

export function createLivePipelineAdapters(root: string): PipelineAdapters {
	const git = new GitAdapter(root);
	const worktreeBase = resolve(root, '.cache', 'harness', 'pipeline-worktrees');

	return {
		isMock: false,
		checkQuota: (provider) => readLiveQuota(provider, root),
		placeHost: (kind, excludeHosts) => placeLiveHost(kind, excludeHosts, root),
		runModule: (input, signal) => runLiveModule(git, worktreeBase, input, signal),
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
	const prompt = buildModulePrompt(input);
	const started = Date.now();
	try {
		const raw = await runClaudeOneShot(worktree, input.rung.model, prompt, signal);
		const tokens = extractTokens(raw);
		const wtGit = new GitAdapter(worktree);
		const commit = await ensureModuleCommit(wtGit, input.module);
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
	const cwd = execution.worktree ?? root;
	const command =
		module.verificationCommand ??
		(module.testFiles.length > 0 ? `bun x vitest run ${module.testFiles.join(' ')}` : 'true');
	try {
		const { stdout, stderr } = await execFileAsync('sh', ['-c', command], {
			cwd,
			signal,
			timeout: 300_000,
			maxBuffer: 4 * 1024 * 1024
		});
		return { passed: true, command, outputTail: capText(`${stdout}\n${stderr}`.trim(), 1600) };
	} catch (error) {
		const err = error as { stdout?: string; stderr?: string; message?: string };
		const combined = `${err.stdout ?? ''}\n${err.stderr ?? ''}\n${err.message ?? ''}`.trim();
		return { passed: false, command, outputTail: capText(combined, 2000) };
	}
}

async function landLiveModule(
	git: GitAdapter,
	module: PipelineModuleContract,
	execution: ModuleExecutionResult,
	targetBranch: string
): Promise<{ landedCommit: string }> {
	if (!execution.commit) throw new Error(`Cannot land ${module.id}: missing commit SHA.`);
	const currentBranch = (await git.run(['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
	if (currentBranch !== targetBranch) await git.run(['checkout', targetBranch]);
	await git.run(['cherry-pick', execution.commit]);
	const landedCommit = (await git.run(['rev-parse', 'HEAD'])).trim();
	if (execution.worktree) {
		await git.run(['worktree', 'remove', '--force', execution.worktree]).catch(() => undefined);
	}
	return { landedCommit };
}

async function runLiveTriage(
	root: string,
	module: PipelineModuleContract,
	failures: readonly string[],
	signal: AbortSignal
): Promise<TriageDecision> {
	const model = 'claude-sonnet-5-5';
	const raw = await runClaudeOneShot(root, model, buildTriagePrompt(module, failures), signal);
	const tokens = extractTokens(raw);
	const parsed = parseJsonObject(raw.result ?? '');
	const action =
		parsed?.action === 'retry-with-hint' || parsed?.action === 'contract-gap'
			? parsed.action
			: 'escalate';
	const hint =
		typeof parsed?.hint === 'string' && parsed.hint.trim()
			? parsed.hint.trim()
			: 'Escalate to next rung and verify all contract invariants.';
	return { action, hint, model, inputTokens: tokens.input, outputTokens: tokens.output };
}

async function runLiveIntegrationReview(
	root: string,
	plan: PipelinePlan,
	landedCommits: readonly { moduleId: string; commit: string }[],
	signal: AbortSignal
): Promise<IntegrationReviewResult> {
	const model = 'claude-sonnet-5-5';
	const raw = await runClaudeOneShot(
		root,
		model,
		buildIntegrationReviewPrompt(plan, landedCommits),
		signal
	);
	const tokens = extractTokens(raw);
	const parsed = parseJsonObject(raw.result ?? '');
	return {
		approved: parsed?.approved !== false,
		summary:
			typeof parsed?.summary === 'string' && parsed.summary.trim()
				? parsed.summary.trim()
				: capText(raw.result ?? 'Integration review complete.', 240),
		model,
		inputTokens: tokens.input,
		outputTokens: tokens.output
	};
}

async function runClaudeOneShot(
	cwd: string,
	model: string,
	prompt: string,
	signal: AbortSignal
): Promise<ClaudeJsonOutput> {
	const { stdout } = await execFileAsync(
		'claude',
		['-p', '--model', model, '--output-format', 'json', '--dangerously-skip-permissions', prompt],
		{ cwd, signal, timeout: 600_000, maxBuffer: 8 * 1024 * 1024 }
	);
	return JSON.parse(stdout) as ClaudeJsonOutput;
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

function extractTokens(raw: ClaudeJsonOutput): { input: number; output: number } {
	const u = raw.usage;
	const input =
		(u?.input_tokens ?? 0) +
		(u?.cache_creation_input_tokens ?? 0) +
		(u?.cache_read_input_tokens ?? 0);
	return { input, output: u?.output_tokens ?? 0 };
}

function parseJsonObject(text: string): Record<string, unknown> | null {
	const match = text.match(/\{[\s\S]*\}/);
	if (!match) return null;
	try {
		return JSON.parse(match[0]) as Record<string, unknown>;
	} catch {
		return null;
	}
}

async function recordLiveNote(root: string, trackerItem: string, message: string): Promise<void> {
	try {
		await execFileAsync('tracker', ['note', trackerItem, message], { cwd: root, timeout: 15_000 });
	} catch {
		/* Progress note failure never aborts deterministic execution. */
	}
}
