// @harness-uid u_kw7hf3onif
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { stripVTControlCharacters } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { diagnosticAnswer } from './factoryRunExit101Json';
import { exit101Diagnostic } from './factoryRunExit101';
import { panicReason } from './factoryRunPanic';
import type { BoundedCommandResult } from '../../../adapters/execution-runtimes/BoundedCommandAdapter.types';
import { modelError, subscriptionInput, subscriptionData } from './factoryRunOutput';
export { modelError } from './factoryRunOutput';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import type * as Run from './factoryRun.types';
import type { FactorySubscriptionRequest } from './factoryRunModel.types';

export const LUNA = 'gpt-6-luna';
const TERRA = 'gpt-6.1-terra';

function subscriptionArgs(model: string, attachments: string[]) {
	const flags = ['exec', '--ephemeral', '--ignore-user-config', '--ignore-rules'];
	const sandbox = ['--skip-git-repo-check', '--sandbox', 'read-only'];
	const config = [
		'approval_policy="never"',
		'features.shell_tool=false',
		'model_provider="openai"',
		'forced_login_method="chatgpt"',
		`model_reasoning_effort="${model === TERRA ? 'low' : 'medium'}"`
	];
	const settings = config.flatMap((value) => ['-c', value]);
	return [...flags, ...sandbox, '-m', model, ...settings, ...attachments, '-'];
}

const unavailable =
	/model[^\n]{0,80}(?:unavailable|not (?:available|supported|found))|model_not_found/i;

async function imageArguments(cwd: string, images: readonly string[]) {
	const args: string[] = [];
	for (const [index, image] of images.entries()) {
		const path = join(cwd, `image-${index + 1}.png`);
		await writeFile(path, image, { encoding: 'base64', mode: 0o600, flag: 'wx' });
		args.push('-i', path);
	}
	return args;
}

// Only static labels may cross the command boundary. Never return captured text or a child error.
const causes: ReadonlyArray<[RegExp, string]> = [
	[/command output limit exceeded/i, 'output limit'],
	[
		/invalid (?:json )?schema|invalid_json_schema|unsupported schema|response_format.{0,160}schema/i,
		'schema rejected'
	],
	[/context (?:length|window)|input too (?:large|long)|request too large|\b413\b/i, 'input limit'],
	[
		/unauthorized|authentication|forbidden|token refresh failed|refresh_token_reused|\b40[13]\b/i,
		'login rejected'
	],
	[/rate[_ -]?limit|usage limit|too many requests|quota|\b429\b/i, 'usage limit'],
	[
		/database (?:is )?(?:locked|busy)|sqlite_busy|failed to acquire (?:a |the )?lock|lock (?:contention|timeout)|already locked/i,
		'local state busy'
	],
	[
		/too many open files|resource temporarily unavailable|no space left|\b(?:EMFILE|ENFILE|EAGAIN|ENOSPC)\b/i,
		'local resource limit'
	],
	[
		/disconnected|connection|timed? out|timeout|stream closed|network|reconnecting|failed to send request|error sending request|\b(?:ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|ENOTFOUND|EAI_AGAIN|50[0234])\b/i,
		'connection failure'
	],
	[/unexpected argument|invalid value|unknown option/i, 'CLI arguments rejected'],
	[unavailable, 'model unavailable']
];

function classify(line: string) {
	return causes.find(([pattern]) => pattern.test(line))?.[1];
}

// Keep the existing model fallback tied to the final CLI error, never an earlier log or prompt.
function failureDetail(stderr: string) {
	const text = stderr.trim();
	let start = text.lastIndexOf('\n') + 1;
	for (const match of text.matchAll(/(^|\n)error:/gi)) start = match.index + match[1].length;
	const end = text.indexOf('\n', start);
	return text.slice(start, end === -1 ? text.length : end);
}

function failureReason(stderr: string) {
	// Codex can echo a large input between the initial diagnostic and the terminal error.
	const tail = stderr.slice(-65536);
	const sample = stderr.length > 65536 ? stderr.slice(0, 8192) + '\n' + tail : tail;
	const lines = stripVTControlCharacters(sample).split('\n');
	const diagnostic =
		/^(?:error\b|warn\b|caused by:|reconnecting\b|\d{4}-\d\d-\d\dT\S+\s+(?:warn|error)\b)/i;
	for (let i = lines.length - 1; i >= 0; i--) {
		const line = lines[i].trim();
		const cause = /^\d{1,2}: /.test(line) && /^caused by:/i.test(lines[i - 1]?.trim() ?? '');
		if (!cause && !diagnostic.test(line)) continue;
		const reason = classify(line);
		if (reason) return reason;
	}
	return classify(failureDetail(tail)) ?? 'execution failed';
}

function childFailure(error: unknown) {
	if (!(error instanceof Error)) return 'execution failed';
	if (error.message.startsWith('Command timed out')) return 'command timeout';
	if ('code' in error && typeof error.code === 'string') {
		if (['ENOENT', 'EACCES', 'ENOEXEC'].includes(error.code)) return 'CLI launch failed';
		if (['EAGAIN', 'ENFILE', 'EMFILE', 'ENOMEM'].includes(error.code))
			return 'local resource limit';
	}
	const reason = classify(error.message.slice(0, 1024));
	if (reason) return reason;
	if ('stderr' in error && typeof error.stderr === 'string') return failureReason(error.stderr);
	return 'execution failed';
}

function executionError(
	reason: string,
	input: string,
	count: number,
	exit?: { code: number; signalLabel?: string }
) {
	const signal = exit?.signalLabel;
	if (signal) reason += ' [' + signal + ']';
	const termination = signal ? 'signal termination' : 'exit ' + (exit?.code ?? 'unavailable');
	const bytes = Buffer.byteLength(input);
	return modelError(
		'E_MODEL_EXEC',
		`Codex ${reason} (${termination}, ${bytes} bytes, ${count} image${count === 1 ? '' : 's'}).`
	);
}

function failedAttempt(
	model: string,
	{ code, stderr, stdout }: BoundedCommandResult,
	input: string,
	diagnostic: ReturnType<typeof exit101Diagnostic>
) {
	if (code === 101) {
		const saved = diagnostic?.save(stderr);
		const reason = panicReason(stderr, input) ?? failureReason(stderr);
		const size = saved?.length ?? Buffer.byteLength(stderr);
		const summary =
			reason === 'execution failed'
				? `inconclusive failure (stderr ${size} B, stdout ${stdout.length} B)`
				: reason;
		return saved ? summary + ' [' + saved.label + ']' : summary;
	}
	if (model !== TERRA && unavailable.test(failureDetail(stderr))) return undefined;
	return failureReason(stderr);
}

const env = { NODE_OPTIONS: undefined, NODE_PATH: undefined, BUN_OPTIONS: undefined };
async function requireLogin(command: BoundedCommandAdapter, cwd: string) {
	const login = await command
		.run('codex', ['login', 'status'], { cwd, env, timeoutMs: 10000 })
		.catch(() => undefined);
	if (login?.code !== 0 || (login.stderr + login.stdout).trim() !== 'Logged in using ChatGPT')
		throw modelError('E_MODEL_AUTH', 'Factory calls require a ChatGPT login in Codex.');
}

async function subscriptionCall(cwd: string, request: FactorySubscriptionRequest, project: string) {
	const command = new BoundedCommandAdapter();
	const { input, args } = await subscriptionInput(cwd, request);
	const images = request.images ?? [];
	const attachments = [...args, ...(await imageArguments(cwd, images))];
	for (const model of request.model === TERRA ? [TERRA] : [LUNA, TERRA]) {
		await requireLogin(command, cwd);
		const diagnostic = exit101Diagnostic(project);
		const run = async (onSpawn = diagnostic?.onSpawn, extra: string[] = [], failure = () => '') => {
			try {
				return await command.run('codex', subscriptionArgs(model, [...attachments, ...extra]), {
					cwd,
					env: diagnostic?.backtrace ? { ...env, RUST_BACKTRACE: '1' } : env,
					onSpawn,
					input,
					timeoutMs: 300000
				});
			} catch (err) {
				throw executionError(childFailure(err) + failure(), input, images.length);
			}
		};
		if (diagnostic?.json) {
			const output = await diagnosticAnswer(project, run, (result, label, signalLabel) => {
				const why = failedAttempt(model, result, input, undefined) ?? 'model unavailable';
				const exit = { code: result.code, signalLabel };
				return executionError(why + ' [' + label + ']', input, images.length, exit);
			});
			return { model, costUsd: 0, data: subscriptionData(request, output) };
		}
		const result = await run();
		if (result.code === 0)
			return { model, costUsd: 0, data: subscriptionData(request, result.stdout.toString('utf8')) };
		const reason = failedAttempt(model, result, input, diagnostic);
		if (reason)
			throw executionError(reason, input, images.length, {
				code: result.code,
				signalLabel: diagnostic?.signalLabel()
			});
	}
	throw modelError('E_MODEL_EXEC', 'Codex subscription request failed.');
}

/** Legacy provider hints cannot select a paid transport. Keep project config out of the CLI. */
export function liveModelCaller(
	project: string,
	_museAdapter?: Run.FactoryRunOptions['museAdapter']
): Run.FactoryRunModelCaller {
	return async (request: FactorySubscriptionRequest) => {
		const cwd = await mkdtemp(join(tmpdir(), 'factory-subscription-'));
		try {
			return await subscriptionCall(cwd, request, project);
		} finally {
			await rm(cwd, { recursive: true, force: true });
		}
	};
}
