import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Command } from 'commander';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { liveModelCaller } from '../src/commands/development-tooling/factory-command/factoryRunSubscription';
import { registerFactoryRun } from '../src/commands/development-tooling/factory-command/registerFactoryRun';
import { writeRelayFactory } from './support/factories/factoryRunFixture';

let home: string;
let made: string[];
const originalExit = process.exitCode;
const luna = 'gpt-6-luna';
const terra = 'gpt-6.1-terra';
const request = {
	stepId: 'draft',
	model: luna,
	effort: 'medium',
	maxBudgetUsd: 1,
	schema: z.object({ draft: z.string() }),
	prompt: 'Draft it.'
};
beforeEach(() => {
	home = fs.mkdtempSync(join(tmpdir(), 'ordinary-subscription-'));
	vi.stubEnv('PATH', home).stubEnv('HOME', home).stubEnv('TMPDIR', home);
	vi.stubEnv('HARNESS_BUILD_MOCK', '0')
		.stubEnv('HARNESS_FACTORY_EXIT101_DIAGNOSTIC', undefined)
		.stubEnv('RUST_BACKTRACE', undefined)
		.stubEnv('HARNESS_FACTORY_EXIT101_JSON', undefined);
	made = [];
	const make = fs.mkdtempSync;
	vi.spyOn(fs, 'mkdtempSync').mockImplementation((prefix) => {
		const dir = make(prefix);
		if (String(prefix).includes('harness-factory-')) made.push(dir);
		return dir;
	});
});
afterEach(() => {
	process.exitCode = originalExit;
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	for (const dir of [...made, home]) fs.rmSync(dir, { recursive: true, force: true });
});

function install(mode: string) {
	fs.writeFileSync(
		join(home, 'codex'),
		`#!${process.execPath}
const fs=require('node:fs'), a=process.argv.slice(2), mode=${JSON.stringify(mode)};
if (a[0]==='login') {console.error('Logged in using ChatGPT');process.exit(0)}
const arg=k=>a[a.indexOf(k)+1], file=a.includes('--output-last-message')?arg('--output-last-message'):null;
const input=fs.readFileSync(0,'utf8');
if (!input.includes('Draft it.')||!input.endsWith(fs.readFileSync(arg('--output-schema'),'utf8'))) process.exit(80);
fs.appendFileSync(__dirname+'/seen',JSON.stringify({file,json:a.includes('--json'),model:arg('-m')})+'\\n');
if (file) {
 const answer='{"draft":"file answer"}';
 const original=fs.lstatSync(file);
 if(!original.isFile()||original.size!==0||(original.mode&511)!==384)process.exit(81);
 if(mode==='missing') fs.unlinkSync(file);
 else if(mode==='link'){fs.unlinkSync(file);fs.symlinkSync(__dirname+'/sibling',file)}
 else if(mode==='oversize') fs.truncateSync(file,8388609);
 else if(mode!=='empty') fs.writeFileSync(file,mode==='invalid'?'PRIVATE_BAD':answer);
}
if (!file || mode==='empty') console.log('{"draft":"PRIVATE_STDOUT"}');
else {
 console.log(JSON.stringify({type:'thread.started',thread_id:'PRIVATE_THREAD'}));
 console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'PRIVATE_BODY'}}));
 console.log(JSON.stringify({type:'turn.completed',usage:{output_tokens:1}}));
}
if (mode==='unavailable'){console.error('ERROR: model_not_found PRIVATE_ERROR');process.exitCode=2}
if (mode==='panic'){console.error("thread 'PRIVATE' panicked at codex-rs/exec/src/main.rs:41:8:");process.exitCode=101}
if (mode==='signal') process.kill(process.pid,'SIGTERM');
`,
		{ mode: 0o700 }
	);
}
function seen(model: string) {
	const entries = fs.readFileSync(join(home, 'seen'), 'utf8').trim().split('\n');
	expect(entries.length, 'one subscription attempt').toBe(1);
	const call = JSON.parse(entries[0]);
	expect(call.json, 'default structured transport').toBe(true);
	expect(call.model).toBe(model);
	expect(made.length).toBe(1);
	expect(dirname(call.file) === made[0]).toBe(true);
	return call.file as string;
}
function cleaned(model = luna) {
	const path = seen(model);
	expect(fs.existsSync(path)).toBe(false);
	expect(fs.existsSync(dirname(path))).toBe(false);
}
it.each([luna, terra])('uses only the final message on ordinary %s success', async (model) => {
	install('ok');
	const result = await liveModelCaller(home)({ ...request, model });
	expect(result.data, 'answer source').toEqual({ draft: 'file answer' });
	cleaned(model);
});
it.each(['unavailable', 'panic', 'signal', 'missing', 'empty', 'invalid', 'oversize'])(
	'cleans an ordinary %s call without exposing evidence or retrying',
	async (mode) => {
		install(mode);
		const error = await liveModelCaller(home)(request).catch((e: Error) => e);
		const exec = ['unavailable', 'panic', 'signal'].includes(mode);
		expect(error).toMatchObject({ code: exec ? 'E_MODEL_EXEC' : 'E_MODEL_OUTPUT' });
		expect(String(error)).not.toMatch(/PRIVATE|harness-factory|SHA-256|pipeBytes|child=|\/tmp\//);
		if (mode === 'panic') expect(String(error)).toContain('Rust panic in exec 41:8');
		if (mode === 'signal') expect(String(error)).toContain('signal termination');
		cleaned();
	}
);
it('leaves a replacement symlink and its neighbor untouched', async () => {
	install('link');
	const neighbor = join(home, 'sibling');
	fs.writeFileSync(neighbor, '{"draft":"PRIVATE_FOREIGN"}');
	await expect(liveModelCaller(home)(request)).rejects.toMatchObject({ code: 'E_MODEL_OUTPUT' });
	expect(fs.lstatSync(seen(luna)).isSymbolicLink()).toBe(true);
	expect(fs.readFileSync(neighbor, 'utf8') === '{"draft":"PRIVATE_FOREIGN"}').toBe(true);
});

async function publicRun(mode: string) {
	install(mode);
	const { planPath, stepsDir } = writeRelayFactory(home);
	const spec = JSON.parse(fs.readFileSync(planPath, 'utf8'));
	spec.flows = [{ name: 'only-draft', steps: ['draft'] }];
	spec.steps[1].retries = { maxAttempts: 3, backoffMs: 0 };
	fs.writeFileSync(planPath, JSON.stringify(spec));
	const build = new Command('build');
	registerFactoryRun(build);
	const log = vi.spyOn(console, 'log').mockImplementation(() => {});
	const args = [
		'run-factory',
		'Relay',
		'--plan',
		planPath,
		'--steps',
		stepsDir,
		'--out',
		join(home, 'out'),
		'--input',
		'checked-brief=sample',
		'--json'
	];
	await build.parseAsync(args, { from: 'user' });
	const raw = fs.readFileSync(join(home, 'out', 'run-receipt.json'), 'utf8');
	expect(raw + JSON.stringify(log.mock.calls)).not.toMatch(
		/PRIVATE|harness-factory-|output-last-message|SHA-256/
	);
	const receipt = JSON.parse(raw);
	expect(JSON.parse(String(log.mock.calls.at(-1)?.[0]))).toEqual(receipt);
	return receipt;
}
it.each(['ok', 'unavailable'])(
	'public build run-factory %s keeps the transport private and single-attempt',
	async (mode) => {
		const receipt = await publicRun(mode);
		const status = mode === 'ok' ? 'passed' : 'failed';
		expect(receipt.status).toBe(status);
		expect(receipt.steps[0]).toMatchObject({ stepId: 'draft', status, attempts: 1 });
		if (mode !== 'ok') expect(receipt.steps[0].errorCode).toBe('E_MODEL_EXEC');
		cleaned();
	}
);

it('fails closed without leaving raw output when removal of the original file is denied', async () => {
	install('ok');
	const unlink = fs.unlinkSync;
	vi.spyOn(fs, 'unlinkSync').mockImplementation((file) => {
		if (made.some((dir) => join(dir, 'last-message') === file)) throw Error('PRIVATE_UNLINK');
		unlink(file);
	});
	const failure = await liveModelCaller(home)(request).catch((e: Error) => e);
	expect(failure).toMatchObject({ code: 'E_MODEL_EXEC' });
	expect(String(failure)).not.toContain('PRIVATE');
	expect(fs.statSync(seen(luna)).size).toBe(0);
});
