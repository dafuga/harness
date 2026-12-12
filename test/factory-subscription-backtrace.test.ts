import { ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { exit101Diagnostic } from '../src/commands/development-tooling/factory-command/factoryRunExit101';
import { liveModelCaller } from '../src/commands/development-tooling/factory-command/factoryRunSubscription';

const flag = 'HARNESS_FACTORY_EXIT101_DIAGNOSTIC';
const trace = 'RUST_BACKTRACE';
const bytes = Buffer.concat([
	Buffer.from('PRIVATE_HEAD\n'),
	Buffer.alloc(100003, 65),
	Buffer.from([0, 255, 194]),
	Buffer.from('\nPRIVATE_TAIL\nERROR: model is unavailable\n')
]);
const digest = createHash('sha256').update(bytes).digest('hex');
let home: string;
let dirs: string[];

beforeEach(() => {
	home = fs.mkdtempSync(join(tmpdir(), 'private-synthetic-'));
	dirs = [];
	vi.stubEnv('PATH', home).stubEnv('HOME', home).stubEnv('TMPDIR', home);
	vi.stubEnv(flag, '1').stubEnv(trace, '1');
	const make = fs.mkdtempSync;
	vi.spyOn(fs, 'mkdtempSync').mockImplementation((prefix) => {
		const dir = make(prefix);
		if (String(prefix).endsWith('harness-factory-exit101-')) dirs.push(dir);
		return dir;
	});
	fs.writeFileSync(join(home, 'input'), bytes);
});
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	for (const dir of [...dirs, home]) fs.rmSync(dir, { recursive: true, force: true });
});

function installFakeCli(signal: boolean) {
	// This executable is the entire PATH. Record booleans and PIDs only.
	fs.writeFileSync(
		join(home, 'codex'),
		`#!${process.execPath}
const fs = require('node:fs'), env = process.env;
const exec = process.argv[2] === 'exec';
const unexpected = env.${flag} !== undefined ||
 (env.${trace} !== undefined && env.${trace} !== '1');
const obs = {pid:process.pid,exec,trace:env.${trace} === '1',unexpected};
fs.appendFileSync(env.HOME+'/seen',JSON.stringify(obs)+'\\n');
if (process.argv[2] === 'login') process.stdout.write('Logged in using ChatGPT');
else if (${signal}) process.kill(process.pid,'SIGTERM');
else {
 fs.readFileSync(0);
 process.stdout.write('PRIVATE_STDOUT');
 const data = fs.readFileSync(env.HOME+'/input');
 process.stderr.write(data.subarray(0,-50));
 process.stderr.write(data.subarray(-50));
 process.exitCode = 101;
}`,
		{ mode: 0o700 }
	);
}

async function invoke(signal = false) {
	installFakeCli(signal);
	const logs = (['error', 'warn', 'log', 'info'] as const).map((key) =>
		vi.spyOn(console, key).mockImplementation(() => {})
	);
	const request = {
		stepId: 'plan-sections',
		model: 'gpt-6-luna',
		effort: 'medium',
		maxBudgetUsd: 1,
		prompt: 'PRIVATE_PROMPT',
		schema: z.object({ result: z.string() }),
		images: ['YQ==']
	};
	const result = await liveModelCaller(home)(request).catch((e: Error) => e);
	if (!(result instanceof Error)) throw Error('expected exec failure');
	expect(result).toMatchObject({ code: 'E_MODEL_EXEC' });
	const exposed =
		String(result) + JSON.stringify(result) + JSON.stringify({ error: result.message });
	expect(
		/private_|private-synthetic|AAAAAA|--ephemeral|ignore-user|image-1|gpt-6|RUST_BACKTRACE|HARNESS_FACTORY|\.stderr|\/tmp\//i.test(
			exposed
		)
	).toBe(false);
	expect(logs.every((log) => !log.mock.calls.length)).toBe(true);
	const observations: { pid: number; exec: boolean; trace: boolean; unexpected: boolean }[] = fs
		.readFileSync(join(home, 'seen'), 'utf8')
		.trim()
		.split('\n')
		.map((l) => JSON.parse(l));
	expect(observations.map((o) => o.exec)).toEqual([false, true]);
	const [login, exec] = observations;
	expect(login.trace || login.unexpected || exec.unexpected).toBe(false);
	expect(exec.pid).not.toBe(login.pid);
	return { exec, login, message: result.message };
}

it('attributes a private byte-exact capture to the dual-opted-in exec child alone', async () => {
	const { exec, login, message } = await invoke();
	expect(exec.trace, 'missing exec-only backtrace').toBe(true);
	expect(message).toContain(
		'child=codex-exec pid=' + exec.pid + ' exit=101 signal=none backtrace=enabled'
	);
	expect(message).not.toContain('pid=' + login.pid + ' ');
	expect(message).toContain('pipeBytes=' + bytes.length + ' capture=exact');
	expect(message).toContain(digest);
	expect(dirs).toHaveLength(1);
	const saved = fs.readFileSync(join(dirs[0], digest + '.stderr'));
	expect(saved.equals(bytes)).toBe(true);
	expect(saved.subarray(-50).equals(bytes.subarray(-50))).toBe(true);
});

it.each([
	[undefined, undefined],
	[undefined, '1'],
	['0', '1'],
	['true', '1'],
	['1', undefined],
	['1', ''],
	['1', 'full'],
	['1', '0'],
	['1', ' 1']
])('requires both explicit flags for backtrace %#', async (enabled, backtrace) => {
	vi.stubEnv(flag, enabled).stubEnv(trace, backtrace);
	const { exec, message } = await invoke();
	expect(exec.trace).toBe(false);
	expect(process.env[trace]).toBe(backtrace);
	expect(message.includes(digest)).toBe(enabled === '1');
	expect(dirs).toHaveLength(enabled === '1' ? 1 : 0);
	if (enabled === '1') expect(message).toContain('backtrace=disabled');
	else expect(message).not.toMatch(/child=|backtrace=|pipeBytes=/);
});

it('distinguishes a signal from numeric exit and writes no exit 101 file', async () => {
	const { exec, message } = await invoke(true);
	expect(message).toContain(
		'child=codex-exec pid=' + exec.pid + ' exit=none signal=SIGTERM backtrace=enabled'
	);
	expect(message).not.toMatch(/exit 1|SHA-256/);
	expect(dirs).toHaveLength(0);
});

it('marks a dropped pipe without EOF as potentially truncated', () => {
	const observer = exit101Diagnostic(home)!;
	const child = new ChildProcess();
	const stderr = new PassThrough();
	Object.defineProperty(child, 'stderr', { value: stderr });
	observer.onSpawn(child);
	stderr.write(bytes);
	child.emit('exit', 101, null);
	stderr.destroy();
	const result = observer.save(bytes.toString('utf8'));
	expect(result.label).toContain('capture=possibly-truncated');
	expect(result.label).not.toContain('capture=exact');
	expect(result.label).toContain(digest);
});

it('never certifies a same-size file with a corrupted tail', async () => {
	const sync = fs.fsyncSync;
	vi.spyOn(fs, 'fsyncSync').mockImplementation((fd) => {
		fs.writeSync(fd, Buffer.from([0]), 0, 1, bytes.length - 1);
		sync(fd);
	});
	const { message } = await invoke();
	expect(message).toContain('private diagnostic unavailable');
	expect(message).not.toMatch(/capture=exact|SHA-256/);
	expect(dirs.every((dir) => !fs.existsSync(dir))).toBe(true);
});
