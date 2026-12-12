import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { liveModelCaller } from '../src/commands/development-tooling/factory-command/factoryRunSubscription';

const enabled = 'HARNESS_FACTORY_EXIT101_DIAGNOSTIC';
const trace = 'RUST_BACKTRACE';
const json = 'HARNESS_FACTORY_EXIT101_JSON';
const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const request = {
	stepId: 'plan-sections',
	model: 'gpt-6-luna',
	effort: 'medium',
	maxBudgetUsd: 1,
	schema: z.object({ result: z.string() }),
	prompt: 'PRIVATE_REQUEST',
	images: ['YQ==', 'Yg==', 'Yw==']
};
const answer = JSON.stringify({ result: 'from file' });
const stream = Buffer.from(
	'{"type":"item.completed","text":"PRIVATE_STREAM"}\n{"type":"error","message":"PRIVATE_DELAYED"}\n'
);
const panic = Buffer.concat([
	Buffer.from([255, 0, 10]),
	Buffer.from("thread 'PRIVATE' panicked at codex-rs/exec/src/main.rs:41:8:\nPRIVATE_DETAIL\n")
]);
let home: string;
let made: string[];
beforeEach(() => {
	home = fs.mkdtempSync(join(tmpdir(), 'json-fake-'));
	fs.mkdirSync(join(home, '.git'));
	vi.stubEnv('PATH', home).stubEnv('HOME', home).stubEnv('TMPDIR', home);
	vi.stubEnv(enabled, '1').stubEnv(trace, '1').stubEnv(json, '1');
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

function install(mode: string) {
	fs.writeFileSync(
		join(home, 'codex'),
		`#!${process.execPath}
const fs=require('node:fs'),args=process.argv.slice(2),env=process.env,home=env.HOME;
const login=args[0]==='login',structured=args.includes('--json'),mode=${JSON.stringify(mode)};
const arg=k=>args[args.indexOf(k)+1];
const file=args.includes('--output-last-message')?arg('--output-last-message'):null;
const input=fs.readFileSync(0,'utf8');
if(env.${enabled}||env.${json})process.exit(88);
fs.appendFileSync(home+'/seen',JSON.stringify({login,structured,file,trace:env.RUST_BACKTRACE,model:arg('-m')})+'\\n');
if(login){process.stdout.write('Logged in using ChatGPT');process.exit(0)}
const images=args.flatMap((v,i)=>v==='-i'?[fs.readFileSync(args[i+1],'utf8')]:[]);
if(images.join('')!=='abc'||!input.includes('PRIVATE_REQUEST')||!input.endsWith(fs.readFileSync(arg('--output-schema'),'utf8')))process.exit(89);
if(mode==='unavailable'){process.stderr.write('ERROR: model_not_found PRIVATE');process.exitCode=2}
else if(!structured){process.stdout.write('{"result":"from stdout"}')}
else {
 if(!file||fs.statSync(file).size!==0||(fs.statSync(file).mode&511)!==384)process.exit(90);
 fs.writeFileSync(file,mode==='invalid'?'PRIVATE_INVALID':${JSON.stringify(answer)});
 const bytes=Buffer.from('${stream.toString('base64')}','base64');
 process.stdout.write(bytes.subarray(0,49));
 setTimeout(()=>{process.stdout.write(bytes.subarray(49));process.stderr.write(Buffer.from('${panic.toString('base64')}','base64'));
 if(mode==='panic')process.exitCode=101},45);
}`,
		{ mode: 0o700 }
	);
}
function seen() {
	return fs
		.readFileSync(join(home, 'seen'), 'utf8')
		.trim()
		.split('\n')
		.map((line) => JSON.parse(line));
}
function verifyStreams(expected = answer) {
	const file = seen()[1].file;
	expect(fs.existsSync(file), 'retained nonempty last message').toBe(true);
	expect(fs.readFileSync(file, 'utf8') === expected).toBe(true);
	expect(fs.lstatSync(file).mode & 0o7777).toBe(0o600);
	expect(fs.lstatSync(join(file, '..')).mode & 0o7777).toBe(0o700);
	expect(made.includes(join(file, '..'))).toBe(true);
	const dirs = made.filter((path) => path.includes('harness-factory-exit101-'));
	expect(dirs.length).toBe(1);
	const dir = dirs[0];
	expect(dir.startsWith(fs.realpathSync(home))).toBe(false);
	expect(fs.lstatSync(dir).mode & 0o7777).toBe(0o700);
	expect(fs.readdirSync(dir).length).toBe(2);
	for (const [suffix, bytes] of [
		['stdout.jsonl', stream],
		['stderr', panic]
	] as const) {
		const path = join(dir, hash(bytes) + '.' + suffix);
		const info = fs.lstatSync(path);
		expect(info.mode & 0o7777).toBe(0o600);
		expect(info.nlink).toBe(1);
		expect(fs.readFileSync(path).equals(bytes)).toBe(true);
	}
}
async function errorFor(mode: string) {
	install(mode);
	const result = await liveModelCaller(home)(request).catch((error: Error) => error);
	if (!(result instanceof Error)) throw Error('expected diagnostic rejection');
	expect(
		/PRIVATE|json-fake-|harness-factory-|output-last-message|\/tmp\//.test(
			result.message + JSON.stringify(result)
		)
	).toBe(false);
	return result;
}

it('uses only the private final answer and retains exact streams even on success', async () => {
	install('success');
	const res = await liveModelCaller(home)(request);
	expect(res.data, 'answer source').toEqual({ result: 'from file' });
	expect(res.model).toBe(request.model);
	const calls = seen();
	expect(calls).toHaveLength(2);
	expect(calls[0]).toMatchObject({ login: true, structured: false, file: null });
	expect(calls[0].trace).toBeUndefined();
	expect(calls[1]).toMatchObject({ structured: true, trace: '1', model: request.model });

	verifyStreams();
});
it('keeps delayed error JSONL and raw stderr with exit and frame, ignoring a valid answer', async () => {
	const error = await errorFor('panic');
	expect(error).toMatchObject({ code: 'E_MODEL_EXEC' });
	expect(error.message).toContain('Rust panic in exec 41:8');
	expect(error.message).toContain('exit=101 signal=none backtrace=enabled');
	expect(error.message).toContain('capture=exact');
	expect(error.message).toContain(hash(stream));
	expect(error.message).toContain(hash(panic));
	expect(error.message).toContain('3 images');
	expect(seen()).toHaveLength(2);
	verifyStreams();
});
it('never falls back to another model for structured diagnostics', async () => {
	const error = await errorFor('unavailable');
	expect(error.message).toContain('exit 2');
	expect(seen()).toHaveLength(2);
});
it('preserves the selected Terra model', async () => {
	install('success');
	const res = await liveModelCaller(home)({ ...request, model: 'gpt-6.1-terra' });
	expect(res.model).toBe('gpt-6.1-terra');
	expect(seen()[1]).toMatchObject({ model: res.model, structured: true });
});
it('does not reinterpret malformed final content as JSONL', async () => {
	expect(await errorFor('invalid')).toMatchObject({ code: 'E_MODEL_OUTPUT' });
	verifyStreams('PRIVATE_INVALID');
});
it.each([
	[enabled, 'true'],
	[trace, 'full'],
	[json, undefined],
	[json, '0'],
	[json, 'true'],
	[json, ' 1']
])('ordinary mode without exact triple opt-in %#', async (key, value) => {
	vi.stubEnv(String(key), value);
	install('ordinary');
	const res = await liveModelCaller(home)(request);
	expect(res.data).toEqual({ result: 'from file' });
	expect(seen()[1]).toMatchObject({ structured: true });
	expect(made.length).toBe(1);
	expect(fs.existsSync(made[0])).toBe(false);
});
