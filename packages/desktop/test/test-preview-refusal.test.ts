import { execFile, spawn } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, test } from 'vitest';
import manifest from '../package.json' with { type: 'json' };
import playwright from '../playwright.config';

/**
 * An ordinary browser run owns its preview. The real configuration is run here against a port
 * that something else already answers on, and against a port that is no port: each time it
 * refuses before any test starts, and no browser is pointed at what this run did not serve.
 */
const desktop = fileURLToPath(new URL('..', import.meta.url));
const servers: Server[] = [];
afterEach(async () => {
	for (const server of servers.splice(0)) {
		server.closeAllConnections();
		await new Promise((closed) => server.close(closed));
	}
});

/** Another checkout's server: it answers every path as a page and keeps who asked. */
async function foreign(port = 0) {
	const agents: string[] = [];
	const server = createServer((request, response) => {
		agents.push(request.headers['user-agent'] ?? '');
		response.writeHead(200, { 'content-type': 'text/html' }).end('<h1>Foreign content</h1>');
	});
	servers.push(server);
	await new Promise<void>((listening) => server.listen(port, '127.0.0.1', listening));
	return { port: String((server.address() as AddressInfo).port), agents };
}

/** One real spec file as `bun run test:e2e` runs it outside a verification, on a named or free port. */
function ordinaryRun(port?: string, spec = 'ui-hosted.spec.ts') {
	const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: '1' };
	if (port === undefined) delete env.HARNESS_DESKTOP_TEST_PORT;
	else env.HARNESS_DESKTOP_TEST_PORT = port;
	delete env.HARNESS_VERIFY;
	const args = ['run', 'test:e2e', spec, '-x'];
	return new Promise<{ code: number; said: string }>((resolve) => {
		execFile('bun', args, { cwd: desktop, env }, (error, stdout, stderr) =>
			resolve({ code: error ? 1 : 0, said: stdout + stderr })
		);
	});
}
const browsers = (agents: string[]) => agents.filter((agent) => /Mozilla|Chrome/.test(agent));

type WebServerConfig = { command: string; url: string; reuseExistingServer: boolean };

/** Read the Playwright webServer config with no port named, as concurrent shared checks do. */
function readUnnamedConfig() {
	const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: '1' };
	delete env.HARNESS_DESKTOP_TEST_PORT;
	delete env.HARNESS_VERIFY;
	const script =
		"import('./playwright.config.ts').then((m) => console.log(JSON.stringify(m.default.webServer)))";
	return new Promise<WebServerConfig>((done, fail) => {
		execFile('bun', ['-e', script], { cwd: desktop, env }, (error, stdout, stderr) => {
			if (error) fail(new Error(stdout + stderr));
			else done(JSON.parse(stdout) as WebServerConfig);
		});
	});
}

/** Start a Playwright webServer command and wait until its URL answers or the server exits. */
async function startWebServer(config: WebServerConfig, cleanups: Array<() => void>) {
	const child = spawn('/bin/sh', ['-c', config.command], {
		cwd: desktop,
		detached: true,
		stdio: ['ignore', 'pipe', 'pipe']
	});
	let output = '';
	child.stdout?.on('data', (chunk) => (output += String(chunk)));
	child.stderr?.on('data', (chunk) => (output += String(chunk)));
	let exited: number | null = null;
	child.on('exit', (code) => (exited = code ?? 1));
	cleanups.push(() => {
		try {
			if (child.pid) process.kill(-child.pid, 'SIGTERM');
		} catch {
			// Process group already exited.
		}
	});
	const deadline = Date.now() + 60_000;
	while (Date.now() < deadline) {
		if (exited !== null) throw new Error(`webServer exited (${exited}): ${output}`);
		try {
			const response = await fetch(config.url);
			if (response.ok) return { url: config.url };
		} catch {
			// Still starting.
		}
		await new Promise((wait) => setTimeout(wait, 250));
	}
	throw new Error(`webServer timed out for ${config.url}: ${output}`);
}

test('a server that already answers on the preview port is refused, and no test is run on it', async () => {
	const other = await foreign();
	const run = await ordinaryRun(other.port);
	expect(browsers(other.agents)).toEqual([]);
	expect(run.said).toContain(`http://127.0.0.1:${other.port} is already used`);
	expect(run.code).not.toBe(0);
}, 120_000);

/** Occupy a known port if nothing else holds it yet; EADDRINUSE means it is already occupied. */
async function occupy(port: number) {
	const agents: string[] = [];
	const server = createServer((request, response) => {
		agents.push(request.headers['user-agent'] ?? '');
		response.writeHead(200, { 'content-type': 'text/html' }).end('<h1>Foreign content</h1>');
	});
	const bound = await new Promise<boolean>((resolve, reject) => {
		server.once('error', (error: NodeJS.ErrnoException) =>
			error.code === 'EADDRINUSE' ? resolve(false) : reject(error)
		);
		server.listen(port, '127.0.0.1', () => resolve(true));
	});
	if (bound) servers.push(server);
	return { agents };
}

test('an unnamed run starts on a free port and passes even when 5796 is occupied', async () => {
	const occupied = await occupy(5796);
	const run = await ordinaryRun(undefined, 'agent-model-choices.spec.ts');
	expect(browsers(occupied.agents)).toEqual([]);
	expect(run.said).not.toContain('is already used');
	expect(run.code).toBe(0);
}, 120_000);

test('two concurrent unnamed webServers start on distinct ports without a port clash', async () => {
	const [firstConfig, secondConfig] = await Promise.all([readUnnamedConfig(), readUnnamedConfig()]);
	const cleanups: Array<() => void> = [];
	try {
		const [first, second] = await Promise.all([
			startWebServer(firstConfig, cleanups),
			startWebServer(secondConfig, cleanups)
		]);
		expect(first.url).not.toBe(second.url);
		expect([firstConfig.reuseExistingServer, secondConfig.reuseExistingServer]).toEqual([
			false,
			false
		]);
	} finally {
		for (const stop of cleanups) stop();
	}
}, 120_000);

test('a port override that is no port is refused by its name before anything starts', async () => {
	const run = await ordinaryRun('5796x');
	expect(run.said).toContain('HARNESS_DESKTOP_TEST_PORT must be a port from 1024 to 65535');
	expect(run.said).not.toContain('Running');
	expect(run.code).not.toBe(0);
}, 120_000);

/** Whether a project's pattern takes a spec, matched as Playwright does on its absolute path. */
const takes = (pattern: unknown, spec: string) =>
	pattern instanceof RegExp && pattern.test(resolve(desktop, playwright.testDir ?? '', spec));
const e2e = resolve(desktop, playwright.testDir ?? '');

/** Whether a spec launches the Electron app, itself or through a local fixture it imports. */
function launchesElectron(spec: string): boolean {
	const source = readFileSync(resolve(e2e, spec), 'utf8');
	const fixtures = [...source.matchAll(/from '\.\/([\w-]+)'/g)].map(([, name]) =>
		readFileSync(resolve(e2e, `${name}.ts`), 'utf8')
	);
	return [source, ...fixtures].some((text) => /\b_electron\b/.test(text));
}

test('test:e2e runs headless chromium without the Electron spec, which only test:native runs', () => {
	const project = (name: string) => playwright.projects?.find((item) => item.name === name);
	const chromium = project('chromium');
	const native = project('native');
	for (const [script, project] of [
		['test:e2e', 'chromium'],
		['test:native', 'native']
	] as const) {
		expect(manifest.scripts[script]).toMatch(
			/^bun \.\.\/\.\.\/src\/(?:cli\/)?index\.ts resources run /
		);
		expect(manifest.scripts[script]).toContain(
			`-- sh -c 'bun ../../src/index.ts test workspace desktop-${project === 'chromium' ? 'web' : 'electron'} -- "$@"' --`
		);
	}
	expect(chromium?.use).toMatchObject({ browserName: 'chromium', headless: true });
	expect(launchesElectron('native-desktop.spec.ts')).toBe(true);
	expect(launchesElectron('ui-hosted.spec.ts')).toBe(false);
	for (const spec of readdirSync(e2e).filter((file) => file.endsWith('.spec.ts'))) {
		const electron = launchesElectron(spec);
		expect(takes(chromium?.testIgnore, spec), `chromium ignores ${spec}`).toBe(electron);
		expect(takes(native?.testMatch, spec), `native matches ${spec}`).toBe(electron);
	}
});
