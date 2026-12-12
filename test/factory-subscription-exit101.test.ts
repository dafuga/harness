import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { BoundedCommandAdapter } from '../src/adapters/execution-runtimes/BoundedCommandAdapter';
import { liveModelCaller } from '../src/commands/development-tooling/factory-command/factoryRunSubscription';

const flag = 'HARNESS_FACTORY_EXIT101_DIAGNOSTIC';
const prefix = 'harness-factory-exit101-';
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const originalOpen = fs.openSync;
let root: string;
let directories: () => string[];
const request = {
	stepId: 'plan-sections',
	model: 'gpt-6-luna',
	effort: 'medium',
	maxBudgetUsd: 1,
	prompt: 'SYNTHETIC_PROMPT',
	schema: z.object({ result: z.string() }),
	images: Array(3).fill('YQ==')
};

beforeEach(() => {
	root = fs.mkdtempSync(join(tmpdir(), 'fake-plan-'));
	fs.mkdirSync(join(root, '.git'));
	vi.stubEnv('PATH', root).stubEnv('HOME', root).stubEnv('TMPDIR', root).stubEnv(flag, '1');
	const made = vi.spyOn(fs, 'mkdtempSync');
	directories = () =>
		made.mock.results.flatMap((r) =>
			r.type === 'return' && typeof r.value === 'string' && basename(r.value).startsWith(prefix)
				? [r.value]
				: []
		);
});
afterEach(() => {
	const dirs = directories();
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
	fs.rmSync(root, { recursive: true, force: true });
});

// The only executable on PATH is this synthetic child. Exercise the real bounded pipes,
// including data that cannot survive a UTF-8 decode and re-encode.
function cli(code = 101, length = 9481) {
	const head = Buffer.from('SYNTHETIC_HEAD\r\n');
	const tail = Buffer.from('\nSYNTHETIC_LAST\nERROR: model is unavailable\n');
	const binary = Buffer.from([0, 255, 194, 10, 240, 159, 153, 130]);
	const bytes = Buffer.concat([
		head,
		binary,
		Buffer.alloc(length - head.length - tail.length - binary.length, 97),
		tail
	]);
	fs.writeFileSync(
		join(root, 'codex'),
		`#!${process.execPath}
const fs=require('node:fs');
if(process.env.${flag}!==undefined)process.exit(93);
if(process.argv[2]==='login'){process.stdout.write('Logged in using ChatGPT');process.exitCode=0;}
else {
 fs.appendFileSync(process.env.HOME+'/attempts','x');
 fs.readFileSync(0);
 process.stderr.write(Buffer.from('SYNTHETIC_HEAD\\r\\n'));
 process.stderr.write(Buffer.from([0,255,194,10,240,159,153,130]));
 process.stderr.write(Buffer.alloc(${bytes.length - head.length - tail.length - binary.length},97));
 process.stderr.write(${JSON.stringify(tail.toString())});
 process.stdout.write('SYNTHETIC_STDOUT');
 process.exitCode=${code};
}`,
		{ mode: 0o700 }
	);
	return bytes;
}
async function failure(cwd = root) {
	const err = await liveModelCaller(cwd)(request).catch((e: Error) => e);
	if (!(err instanceof Error)) throw Error('expected failure');
	expect(err).toMatchObject({ code: 'E_MODEL_EXEC' });
	const exposed = String(err) + JSON.stringify(err) + JSON.stringify({ error: err.message });
	expect(/SYNTHETIC|factory-exit101-|\.stderr|\/private\/|\.bin|fake-plan-/.test(exposed)).toBe(
		false
	);
	return err.message;
}
function attempts() {
	return fs.statSync(join(root, 'attempts')).size;
}

it.each([9481, 100003])(
	'preserves every bounded byte privately on terminal 101 (%i)',
	async (length) => {
		const bytes = cli(101, length);
		const digest = hash(bytes);
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const info = vi.spyOn(console, 'log').mockImplementation(() => {});
		const message = await failure();
		expect(attempts()).toBe(1);
		expect(message.includes('exit 101')).toBe(true);
		expect(message.includes(digest), 'missing complete stderr digest').toBe(true);
		expect(log.mock.calls.length + warn.mock.calls.length + info.mock.calls.length).toBe(0);
		const dirs = directories();
		expect(dirs.length).toBe(1);
		const dir = dirs[0];
		expect(fs.realpathSync(dir) === dir).toBe(true);
		expect(dir.startsWith(fs.realpathSync(root) + '/')).toBe(false);
		expect(fs.lstatSync(dir).mode & 0o777).toBe(0o700);
		const names = fs.readdirSync(dir);
		expect(names.length).toBe(1);
		const path = join(dir, names[0]);
		const stat = fs.lstatSync(path);
		expect(stat.isFile() && stat.nlink === 1).toBe(true);
		expect(stat.mode & 0o777).toBe(0o600);
		expect(fs.readFileSync(path).equals(bytes)).toBe(true);
		expect(fs.readdirSync(root).sort()).toEqual(['.git', 'attempts', 'codex']);
	}
);

it.each([undefined, '', 'true', '0', '/tmp/unsafe'])(
	'has no opt-in by default or from a path %#',
	async (setting) => {
		vi.stubEnv(flag, setting);
		const bytes = cli();
		const message = await failure();
		expect(attempts()).toBe(1);
		expect(message.includes(hash(bytes))).toBe(false);
		expect(directories()).toHaveLength(0);
	}
);
it('does not store a different failure or a successful response', async () => {
	const run = vi
		.spyOn(BoundedCommandAdapter.prototype, 'run')
		.mockImplementation(async (_cmd, args = []) => {
			if (args[0] === 'login')
				return { code: 0, stdout: Buffer.alloc(0), stderr: 'Logged in using ChatGPT' };
			return { code: 17, stdout: Buffer.alloc(0), stderr: 'SYNTHETIC_SECRET' };
		});
	await failure();
	run
		.mockResolvedValueOnce({ code: 0, stdout: Buffer.alloc(0), stderr: 'Logged in using ChatGPT' })
		.mockResolvedValueOnce({
			code: 0,
			stdout: Buffer.from('{"result":"ok"}'),
			stderr: 'SYNTHETIC_SECRET'
		});
	await expect(liveModelCaller(root)(request)).resolves.toMatchObject({ data: { result: 'ok' } });
	expect(directories()).toHaveLength(0);
});
it('makes a fresh directory even for identical failures', async () => {
	const bytes = cli();
	for (let i = 0; i < 2; i++) expect((await failure()).includes(hash(bytes))).toBe(true);
	expect(new Set(directories()).size).toBe(2);
	expect(attempts()).toBe(2);
});
it.each(['symlink', 'existing', 'denied'])(
	'refuses %s without disclosure or retry',
	async (kind) => {
		const bytes = cli();
		const neighbor = join(root, 'neighbor');
		fs.writeFileSync(neighbor, 'unchanged');
		let intercepted = false;
		vi.spyOn(fs, 'openSync').mockImplementation((path, flags, mode) => {
			if (!intercepted && String(path).includes('/' + prefix)) {
				intercepted = true;
				if (kind === 'denied') throw Error('SYNTHETIC_PRIVATE_PATH');
				if (kind === 'symlink') fs.symlinkSync(neighbor, path);
				else fs.writeFileSync(path, 'preserve');
			}
			return originalOpen(path, flags, mode);
		});
		const message = await failure();
		expect(intercepted).toBe(true);
		expect(message.includes('diagnostic unavailable')).toBe(true);
		expect(message.includes(hash(bytes))).toBe(false);
		expect(fs.readFileSync(neighbor, 'utf8') === 'unchanged').toBe(true);
		if (kind === 'existing') {
			const dir = directories()[0];
			expect(fs.readFileSync(join(dir, fs.readdirSync(dir)[0]), 'utf8') === 'preserve').toBe(true);
		}
		expect(attempts()).toBe(1);
	}
);
it('cannot place evidence under a selected project ancestor', async () => {
	cli();
	const message = await failure('/');
	expect(message.includes('diagnostic unavailable')).toBe(true);
	expect(directories()).toHaveLength(0);
	expect(attempts()).toBe(1);
});
it('refuses a swapped parent before writing any private bytes', async () => {
	cli();
	const other = join(root, 'untrusted');
	fs.mkdirSync(other);
	vi.spyOn(fs, 'openSync').mockImplementation((path, flags, mode) => {
		if (String(path).includes('/' + prefix)) {
			const dir = directories()[0];
			fs.rmdirSync(dir);
			fs.symlinkSync(other, dir);
		}
		return originalOpen(path, flags, mode);
	});
	expect((await failure()).includes('diagnostic unavailable')).toBe(true);
	expect(fs.readdirSync(other).every((name) => fs.statSync(join(other, name)).size === 0)).toBe(
		true
	);
	expect(attempts()).toBe(1);
});
