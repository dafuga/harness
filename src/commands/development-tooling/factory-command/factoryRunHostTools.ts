// @harness-uid u_op6cgsqhdq
// @harness-uid u_7vekt3ht01
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import type { FactoryJsonRecord } from './factoryBuild.types';
import type { FactoryRunReceipt } from './factoryRun.types';

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

function shellQuote(value: string): string {
	return `'${value.replace(/'/g, `'\\''`)}'`;
}

function optText(value: unknown): string | undefined {
	return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function runShellCapture(
	cmd: string,
	args: string[],
	cwd: string,
	timeoutMs = 120_000
): { ok: boolean; stdout: string; stderr: string; exitCode: number } {
	try {
		const stdout = execFileSync(cmd, args, {
			cwd,
			encoding: 'utf8',
			timeout: timeoutMs,
			stdio: ['ignore', 'pipe', 'pipe']
		});
		return { ok: true, stdout: stdout.trim(), stderr: '', exitCode: 0 };
	} catch (err) {
		const e = err as { stdout?: Buffer | string; stderr?: Buffer | string; status?: number };
		const stdout = typeof e.stdout === 'string' ? e.stdout : (e.stdout?.toString('utf8') ?? '');
		const stderr = typeof e.stderr === 'string' ? e.stderr : (e.stderr?.toString('utf8') ?? '');
		const exitCode = typeof e.status === 'number' ? e.status : 1;
		return { ok: false, stdout: stdout.trim(), stderr: stderr.trim(), exitCode };
	}
}

/** Run a command on dcnuc3 wrapped in `tracker host-work ssh dcnuc3 -- ssh dcnuc3 ...`. */
export function sshDcnuc3Action(root: string, request: FactoryJsonRecord): FactoryJsonRecord {
	const command = optText(request.command);
	if (!command) throw coded('E_BAD_ACTION_REQUEST', 'ssh:dcnuc3 requires a command');
	const cwd = optText(request.cwd);
	const remoteCmd = cwd ? `cd ${shellQuote(cwd)} && ${command}` : command;
	const args = [
		'host-work',
		'ssh',
		'dcnuc3',
		'--',
		'ssh',
		'-o',
		'BatchMode=yes',
		'-o',
		'ConnectTimeout=15',
		'dcnuc3',
		remoteCmd
	];
	const res = runShellCapture('tracker', args, root, 180_000);
	return { ok: res.ok, stdout: res.stdout, stderr: res.stderr, exitCode: res.exitCode };
}

function resolveTargetFactoryName(root: string, request: Record<string, unknown>): string {
	const direct = optText(request.name) ?? optText(request.factory);
	if (direct) return direct;
	const planPath = optText(request.planPath) ?? optText(request.path);
	if (!planPath) return '';
	const normalized = resolve(root, planPath);
	const base = basename(normalized);
	return base === 'factory.json'
		? basename(resolve(normalized, '..'))
		: base.replace(/\.json$/i, '');
}

function mapReceiptSteps(receipt: FactoryRunReceipt): Record<string, unknown>[] {
	return receipt.steps.map((s) => ({
		stepId: s.stepId,
		status: s.status,
		outputs: s.outputs,
		attempts: s.attempts,
		costUsd: s.costUsd,
		...(s.error ? { error: s.error } : {}),
		...(s.errorCode ? { errorCode: s.errorCode } : {})
	}));
}

function parseTargetRunOpts(request: Record<string, unknown>) {
	const budget = request.budgetUsd;
	const inputs =
		request.inputs && typeof request.inputs === 'object' && !Array.isArray(request.inputs)
			? (request.inputs as Record<string, unknown>)
			: {};
	return {
		planPath: optText(request.planPath),
		mock: request.mock !== false,
		budgetUsd: typeof budget === 'number' && budget > 0 ? budget : undefined,
		maxModel: optText(request.maxModel),
		flow: optText(request.flow),
		inputs
	};
}

/** Execute a target factory's real built steps via `runFactory()` (mock or live). */
export async function runTargetFactoryAction(
	root: string,
	outDir: string,
	request: FactoryJsonRecord
): Promise<FactoryJsonRecord> {
	const name = resolveTargetFactoryName(root, request);
	if (!name) {
		throw coded('E_BAD_ACTION_REQUEST', 'run-target-factory requires name or planPath');
	}
	const { runFactory } = await import('./factoryRunRunner');
	const opts = parseTargetRunOpts(request);
	const receipt = await runFactory(name, {
		root,
		outDir: join(outDir, 'target-runs', name),
		...opts
	});
	return {
		ok: receipt.status === 'passed',
		status: receipt.status,
		stoppedAt: receipt.stoppedAt,
		stepResults: mapReceiptSteps(receipt),
		targetOutputs: {
			factory: receipt.name,
			flow: receipt.flow,
			mode: receipt.mode,
			status: receipt.status,
			costUsd: receipt.costUsd,
			paidCalls: receipt.paidCalls,
			modelCalls: receipt.modelCalls,
			receiptPath: receipt.receiptPath,
			...(receipt.stoppedAt ? { stoppedAt: receipt.stoppedAt } : {})
		},
		costUsd: receipt.costUsd,
		paidCalls: receipt.paidCalls,
		receiptPath: receipt.receiptPath
	};
}

function toTesterReply(res: { ok: boolean; stdout: string; stderr: string; exitCode: number }) {
	return {
		ok: true,
		passed: res.ok,
		stdout: res.stdout,
		stderr: res.stderr,
		exitCode: res.exitCode
	};
}

async function runTargetTest(
	root: string,
	outDir: string,
	cwd: string,
	request: Record<string, unknown>
): Promise<Record<string, unknown>> {
	const command = optText(request.command) ?? '';
	const pageOrFactory = optText(request.target) ?? command.replace(/^page-test\s+/, '').trim();
	if (!pageOrFactory) {
		throw coded('E_BAD_ACTION_REQUEST', 'tester:run requires command or target');
	}
	if (existsSync(join(root, 'designs', 'factories', pageOrFactory, 'factory.json'))) {
		const res = await runTargetFactoryAction(root, outDir, {
			name: pageOrFactory,
			mock: request.mock !== false
		});
		return { ok: true, passed: res.ok === true, ...res };
	}
	const testPath = optText(request.testPath);
	const resolvedTest = testPath ? resolve(root, testPath) : '';
	if (resolvedTest && existsSync(resolvedTest)) {
		return toTesterReply(runShellCapture('bun', ['test', resolvedTest], cwd));
	}
	return toTesterReply(runShellCapture('bun', ['test', '--test-name-pattern', pageOrFactory], cwd));
}

/** Run real tests for `tester:run`: explicit shell command, factory target, or matching bun test. */
export async function testerRunAction(
	root: string,
	outDir: string,
	request: FactoryJsonRecord
): Promise<FactoryJsonRecord> {
	const command = optText(request.command);
	const cwd = request.cwd ? resolve(root, String(request.cwd)) : root;
	if (command && !command.startsWith('page-test ')) {
		return toTesterReply(runShellCapture('sh', ['-lc', command], cwd));
	}
	return runTargetTest(root, outDir, cwd, request);
}
