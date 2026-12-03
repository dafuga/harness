// @harness-uid u_57mi4vocki
import { spawn } from 'node:child_process';
import { buildIntegrationReviewPrompt, buildTriagePrompt, capText } from './escalationPolicy';
import type {
	ClaudeJsonOutput,
	IntegrationReviewResult,
	PipelineModuleContract,
	PipelinePlan,
	TriageDecision
} from './taskPipeline.types';

export function runClaudeOneShot(
	cwd: string,
	model: string,
	prompt: string,
	signal: AbortSignal
): Promise<ClaudeJsonOutput> {
	const args = [
		'-p',
		'--model',
		model,
		'--output-format',
		'json',
		'--strict-mcp-config',
		'--no-session-persistence',
		'--dangerously-skip-permissions',
		prompt
	];
	return new Promise((resolvePromise, reject) => {
		const child = spawn('claude', args, { cwd, signal, stdio: ['ignore', 'pipe', 'pipe'] });
		let stdout = '';
		let stderr = '';
		child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString('utf8')));
		child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString('utf8')));
		child.on('error', reject);
		child.on('close', (code) => {
			const parsed = parseJsonObject(stdout) as ClaudeJsonOutput | null;
			if (parsed) {
				resolvePromise(parsed);
				return;
			}
			if (code === 0) {
				resolvePromise({ result: stdout.trim(), is_error: false });
				return;
			}
			reject(new Error(capText(stderr.trim() || stdout.trim() || `claude exit ${code}`, 600)));
		});
	});
}

export async function runLiveTriage(
	root: string,
	module: PipelineModuleContract,
	failures: readonly string[],
	signal: AbortSignal
): Promise<TriageDecision> {
	const model = 'claude-sonnet-5-5';
	try {
		const raw = await runClaudeOneShot(root, model, buildTriagePrompt(module, failures), signal);
		return parseTriageResult(raw, model);
	} catch (error) {
		const msg = error instanceof Error ? capText(error.message, 160) : 'triage unavailable';
		return { action: 'escalate', hint: `Fallback escalation (${msg})`, model };
	}
}

export async function runLiveIntegrationReview(
	root: string,
	plan: PipelinePlan,
	landedCommits: readonly { moduleId: string; commit: string }[],
	signal: AbortSignal
): Promise<IntegrationReviewResult> {
	const model = 'claude-sonnet-5-5';
	try {
		const prompt = buildIntegrationReviewPrompt(plan, landedCommits);
		const raw = await runClaudeOneShot(root, model, prompt, signal);
		const tokens = extractTokens(raw);
		const parsed = parseJsonObject(raw.result ?? '');
		const summary =
			typeof parsed?.summary === 'string' && parsed.summary.trim()
				? parsed.summary.trim()
				: capText(raw.result ?? 'Integration review complete.', 240);
		return {
			approved: !raw.is_error && parsed?.approved !== false,
			summary,
			model,
			inputTokens: tokens.input,
			outputTokens: tokens.output
		};
	} catch (error) {
		const msg = error instanceof Error ? capText(error.message, 180) : 'review unavailable';
		return { approved: false, summary: `Integration review error: ${msg}`, model };
	}
}

export function extractTokens(raw: ClaudeJsonOutput): { input: number; output: number } {
	const u = raw.usage;
	const input =
		(u?.input_tokens ?? 0) +
		(u?.cache_creation_input_tokens ?? 0) +
		(u?.cache_read_input_tokens ?? 0);
	return { input, output: u?.output_tokens ?? 0 };
}

function parseTriageResult(raw: ClaudeJsonOutput, model: string): TriageDecision {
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

function parseJsonObject(text: string): Record<string, unknown> | null {
	const match = text.match(/\{[\s\S]*\}/);
	if (!match) return null;
	try {
		return JSON.parse(match[0]) as Record<string, unknown>;
	} catch {
		return null;
	}
}
