#!/usr/bin/env node
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { execFileSync, spawn } from 'node:child_process';
import { readSync } from 'node:fs';

function readHeaderLine(maxBytes = 16 * 1024) {
	const buf = Buffer.alloc(maxBytes);
	let offset = 0;
	const one = Buffer.alloc(1);
	while (offset < maxBytes) {
		const n = readSync(0, one, 0, 1, null);
		if (n === 0) break;
		if (one[0] === 0x0a) break;
		buf[offset++] = one[0];
	}
	const text = buf.subarray(0, offset).toString('utf8');
	buf.fill(0);
	one.fill(0);
	if (!text) throw new Error('Missing Mythos runner payload.');
	return JSON.parse(text);
}

function verifyCanadaExit() {
	const country = execFileSync('curl', ['-fsS', '--max-time', '10', 'https://ipinfo.io/country'], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore']
	}).trim();
	if (country !== 'CA') {
		throw new Error(
			`Refusing Mythos execution: exit country is ${country || 'unknown'}, expected CA.`
		);
	}
	return country;
}

const payload = readHeaderLine();
const country = verifyCanadaExit();

if (payload.checkOnly) {
	process.stdout.write(JSON.stringify({ ok: true, country }) + '\n');
	process.exit(0);
}

if (typeof payload.apiKey !== 'string' || !payload.apiKey.startsWith('sk-ant-')) {
	throw new Error('Missing or invalid Mythos API key payload.');
}

const model =
	typeof payload.model === 'string' && payload.model ? payload.model : 'claude-mythos-5-2';
const extraArgs = Array.isArray(payload.args) ? payload.args.map(String) : [];

if (payload.verifyKeyOnly) {
	const body = JSON.stringify({
		model,
		max_tokens: 8,
		messages: [{ role: 'user', content: 'Reply with exactly OK' }]
	});
	const status = execFileSync(
		'curl',
		[
			'-sS',
			'-o',
			'/dev/null',
			'-w',
			'%{http_code}',
			'--max-time',
			'30',
			'-H',
			`x-api-key: ${payload.apiKey}`,
			'-H',
			'anthropic-version: 2023-06-01',
			'-H',
			'content-type: application/json',
			'-d',
			body,
			'https://api.anthropic.com/v1/messages'
		],
		{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
	).trim();
	payload.apiKey = '';
	if (status !== '200') {
		throw new Error(`Mythos key readback call failed with HTTP ${status}.`);
	}
	process.stdout.write(JSON.stringify({ ok: true, country, status: 200, model }) + '\n');
	process.exit(0);
}

const env = {
	PATH: process.env.PATH ?? '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
	HOME: process.env.HOME ?? '/home/mythos',
	LANG: process.env.LANG ?? 'C.UTF-8',
	TERM: process.env.TERM ?? 'xterm-256color',
	ANTHROPIC_API_KEY: payload.apiKey
};
payload.apiKey = '';

const claudeArgs = ['--model', model, ...extraArgs];
const child = spawn('claude', claudeArgs, {
	cwd: typeof payload.cwd === 'string' && payload.cwd ? payload.cwd : '/workspace',
	env,
	stdio: 'inherit'
});
env.ANTHROPIC_API_KEY = '';

child.once('error', (error) => {
	process.stderr.write(`Failed to start Claude Code: ${error.message}\n`);
	process.exit(1);
});
child.once('close', (code, signal) => {
	process.exit(code ?? (signal ? 1 : 0));
});
