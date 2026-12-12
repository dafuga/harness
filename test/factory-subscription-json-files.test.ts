import { ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { BoundedCommandAdapter } from '../src/adapters/execution-runtimes/BoundedCommandAdapter';
import { liveModelCaller } from '../src/commands/development-tooling/factory-command/factoryRunSubscription';

let home: string;
let made: string[];
const max = 8 * 1024 * 1024;
const request = {
	stepId: 'infer-data',
	model: 'gpt-6-luna',
	effort: 'medium',
	maxBudgetUsd: 1,
	schema: z.object({ result: z.string() }),
	prompt: 'PRIVATE_REQUEST'
};
beforeEach(() => {
	home = fs.mkdtempSync(join(tmpdir(), 'json-private-'));
	fs.writeFileSync(join(home, 'neighbor'), '{"result":"PRIVATE_NEIGHBOR"}');
	vi.stubEnv('PATH', home).stubEnv('HOME', home).stubEnv('TMPDIR', home);
	vi.stubEnv('HARNESS_FACTORY_EXIT101_JSON', '1')
		.stubEnv('HARNESS_FACTORY_EXIT101_DIAGNOSTIC', '1')
		.stubEnv('RUST_BACKTRACE', '1');
	made = [];
	const make = fs.mkdtempSync;
	vi.spyOn(fs, 'mkdtempSync').mockImplementation((prefix) => {
		const path = make(prefix);
		if (String(prefix).includes('harness-factory-')) made.push(path);
		return path;
	});
});
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	for (const path of [...made, home]) fs.rmSync(path, { recursive: true, force: true });
});
function fake(mode: string) {
	fs.writeFileSync(
		join(home, 'codex'),
		`#!${process.execPath}
const fs=require('node:fs'),args=process.argv.slice(2),home=process.env.HOME,mode=${JSON.stringify(mode)};
if(args[0]==='login'){process.stdout.write('Logged in using ChatGPT');process.exit(0)}
fs.readFileSync(0);
fs.appendFileSync(home+'/exec','1');
const name=args[args.indexOf('--output-last-message')+1];
process.stdout.write('{"result":"PRIVATE_STDOUT"}');
if(args.includes('--json')){
 const answer='{"result":"PRIVATE_ANSWER"}';
 if(mode!=='empty')fs.writeFileSync(name,answer);
 switch(mode){
 case 'missing':fs.unlinkSync(name);break;
 case 'replace':fs.unlinkSync(name);fs.writeFileSync(name,answer,{mode:384});break;
 case 'link':fs.unlinkSync(name);fs.symlinkSync(home+'/neighbor',name);break;
 case 'hardlink':fs.linkSync(name,home+'/link');break;
 case 'permissions':fs.chmodSync(name,420);break;
 case 'oversized':fs.truncateSync(name,${max}+1);break;
 case 'invalid-utf8':fs.writeFileSync(name,Buffer.concat([Buffer.from('{"result":"'),Buffer.from([255]),Buffer.from('"}')]));break;
 case 'combined':process.stderr.write(Buffer.alloc(${max}));break;
 case 'signal':process.kill(process.pid,'SIGTERM');break;
 }
}`,
		{ mode: 0o700 }
	);
}
async function failure(project = home) {
	const result = await liveModelCaller(project)(request).catch((e: Error) => e);
	if (!(result instanceof Error)) throw Error('accepted unsafe final message');
	expect(
		/PRIVATE|json-private|\/tmp\/|harness-factory/.test(result.message + JSON.stringify(result))
	).toBe(false);
	return result;
}
it.each([
	'empty',
	'missing',
	'replace',
	'link',
	'hardlink',
	'permissions',
	'oversized',
	'invalid-utf8'
])('refuses %s answer without falling back to stdout', async (mode) => {
	fake(mode);
	const error = await failure();
	expect(error).toMatchObject({ code: 'E_MODEL_OUTPUT' });
	expect(fs.readFileSync(join(home, 'neighbor'), 'utf8') === '{"result":"PRIVATE_NEIGHBOR"}').toBe(
		true
	);
	expect(fs.readFileSync(join(home, 'exec'), 'utf8')).toBe('1');
});
it('keeps the combined adapter bound', async () => {
	fake('combined');
	expect((await failure()).message).toContain('output limit');
	const files = made
		.filter((dir) => dir.includes('harness-factory-exit101-'))
		.flatMap((dir) =>
			fs.existsSync(dir) ? fs.readdirSync(dir).map((name) => join(dir, name)) : []
		);
	expect(files.length).toBe(2);
	expect(files.reduce((n, f) => n + fs.statSync(f).size, 0)).toBeLessThanOrEqual(max);
});
it('reports actual signal termination instead of an invented exit', async () => {
	fake('signal');
	const error = await failure();
	expect(error.message).toContain('signal termination');
	expect(error.message).toContain('signal=SIGTERM');
});
it('cannot place an answer under an enclosing project', async () => {
	fake('missing');
	expect(await failure('/')).toMatchObject({ code: 'E_MODEL_EXEC' });
	expect(fs.existsSync(join(home, 'exec'))).toBe(false);
});
const missingProof = ['stdout', 'stderr', 'mismatch', 'direct exit'];
it.each(missingProof.flatMap((mode) => [true, false].map((retain) => ({ mode, retain }))))(
	'rejects incomplete $mode proof with retention $retain',
	async ({ mode, retain }) => {
		if (!retain) vi.stubEnv('HARNESS_FACTORY_EXIT101_DIAGNOSTIC', undefined);
		const run = vi.spyOn(BoundedCommandAdapter.prototype, 'run');
		run.mockResolvedValueOnce({
			code: 0,
			stdout: Buffer.from('Logged in using ChatGPT'),
			stderr: ''
		});
		run.mockImplementationOnce(async (_, args = [], options = {}) => {
			const file = args[args.indexOf('--output-last-message') + 1];
			if (args.includes('--json')) fs.writeFileSync(file, '{"result":"ok"}');
			const child = new ChildProcess();
			const stdout = new PassThrough(),
				stderr = new PassThrough();
			Object.assign(child, { stdout, stderr });
			options.onSpawn?.(child);
			const answer = Buffer.from('{"result":"ok"}');
			stdout.write(answer);
			if (mode !== 'stdout') stdout.end();
			if (mode !== 'stderr') stderr.end();
			if (mode !== 'direct exit') child.emit('exit', 0, null);
			await new Promise((resolve) => globalThis.setTimeout(resolve, 5));
			stdout.destroy();
			stderr.destroy();
			return { code: 0, stdout: answer, stderr: mode === 'mismatch' ? 'PRIVATE_WRONG' : '' };
		});
		const error = await failure();
		expect(error).toMatchObject({ code: 'E_MODEL_EXEC' });
		if (!retain) {
			expect(error.message).not.toMatch(/SHA-256|capture=|pipeBytes|child=/);
			expect(made.length).toBe(1);
			expect(fs.existsSync(made[0])).toBe(false);
		} else if (mode === 'direct exit') expect(error.message).toContain('exit=unknown');
		else {
			expect(error.message).toContain('capture=possibly-truncated');
			expect(error.message).not.toContain('capture=exact');
		}
		expect(run).toHaveBeenCalledTimes(2);
	}
);

it('refuses a successful exit if raw evidence fails private readback', async () => {
	fake('success');
	const sync = fs.fsyncSync;
	vi.spyOn(fs, 'fsyncSync').mockImplementation((fd) => {
		sync(fd);
		if (fs.fstatSync(fd).size) fs.writeSync(fd, Buffer.from('X'), 0, 1, 0);
	});
	const error = await failure();
	expect(error.message).toContain('capture=unavailable');
	expect(error.message).not.toContain('capture=exact');
});
