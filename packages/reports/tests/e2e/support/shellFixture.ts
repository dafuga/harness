import type { ShellPage } from './shellFixture.types';
import type { Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasPreparedShellFixture } from './shellFixtureRevision';
import { BuildIdentityService } from '../../../../../src/services/verification-evidence/BuildIdentityService';
import {
	evidenceRequested,
	recordCapture
} from '../../../../../src/utils/reports-media/record-capture/recordCapture';

/** The address the fixture pages are opened at; nothing listens there. */
export const shellOrigin = 'http://shell.fixture';
const config = 'src/configs/development-tooling/shellViteConfig.ts';
/** Where the setup of a verification compiles the fixture: the build its captures are tied to. */
const compiled = 'output/shell-fixture';
const types: Record<string, string> = { js: 'text/javascript', css: 'text/css' };
const shellDocument =
	'<!doctype html><html lang="en"><head><meta charset="utf-8">' +
	'<meta name="viewport" content="width=device-width, initial-scale=1"><title>Shell</title>' +
	'<link rel="stylesheet" href="/page.css"></head><body><div id="app"></div>' +
	'<script src="/page.iife.js"></script></body></html>';

/** Compile once in the Reports workspace before the catalog browser workers start. */
export default function prepareCatalogFixture(): () => void {
	const entryDirectory = process.cwd();
	process.chdir(fileURLToPath(new URL('../../../', import.meta.url)));
	try {
		const home = buildShellFixture(['catalog']);
		process.env.HARNESS_CATALOG_FIXTURE = resolve(home);
		return () => {
			try {
				removeShellFixture(home);
			} finally {
				delete process.env.HARNESS_CATALOG_FIXTURE;
				process.chdir(entryDirectory);
			}
		};
	} catch (error) {
		process.chdir(entryDirectory);
		throw error;
	}
}

/**
 * Builds the asked pages of the shell fixture into a directory of this run. A page that does
 * not build is left out, and opening it says so; another page is still there to be looked at.
 * Serve the prepared verification fixture or one built from the same clean Git revision.
 */
export function buildShellFixture(pages: ShellPage[]): string {
	if (process.env.HARNESS_VERIFY || hasPreparedShellFixture(compiled, pages)) return compiled;
	prepareWorkspaces();
	mkdirSync('output', { recursive: true });
	const home = mkdtempSync(join('output', 'shell-fixture-'));
	for (const page of pages) {
		const env = { ...process.env, SHELL_FIXTURE_PAGE: page, SHELL_FIXTURE_OUT: join(home, page) };
		try {
			execFileSync('bun', ['x', 'vite', 'build', '--config', config], { env, stdio: 'pipe' });
		} catch (reason) {
			const said = String((reason as { stderr?: Buffer }).stderr ?? reason);
			console.warn(`the ${page} page of the shell fixture did not build:\n${said.slice(0, 600)}`);
			if (page === 'catalog') {
				removeShellFixture(home);
				throw reason;
			}
		}
	}
	return home;
}

/** Cross-workspace components need each application's generated SvelteKit type configuration. */
function prepareWorkspaces() {
	for (const directory of ['.', '../desktop', '../hub']) {
		execFileSync('bun', ['x', 'svelte-kit', 'sync'], { cwd: resolve(directory), stdio: 'pipe' });
	}
}

/** Removes what this run built; what a verification compiled is not this run's to remove. */
export function removeShellFixture(home: string): void {
	if (home !== compiled) rmSync(home, { recursive: true, force: true });
}

/**
 * Opens a page of the fixture. Its script and stylesheet are answered from the files of this
 * run, and every other path is the page itself, as a host serves the console at any address.
 */
export async function openShellPage(
	page: Page,
	home: string,
	name: ShellPage,
	search = ''
): Promise<void> {
	const built = join(home, name);
	if (!existsSync(join(built, 'page.iife.js')))
		throw new Error(`the ${name} page of the shell fixture was not built`);
	await page.route(`${shellOrigin}/**`, (route) => {
		const file = /\/(page\.(?:iife\.js|css))$/.exec(new URL(route.request().url()).pathname)?.[1];
		if (!file) return route.fulfill({ contentType: 'text/html', body: shellDocument });
		const contentType = types[file.split('.').pop() ?? ''];
		return route.fulfill({ contentType, body: readFileSync(join(built, file)) });
	});
	await page.goto(`${shellOrigin}/${search}`);
}

/** Give browser-created tabs a real destination, including their first navigation. */
export async function serveShellFixture(home: string, name: ShellPage) {
	const script = readFileSync(join(home, name, 'page.iife.js'));
	const stylesheet = readFileSync(join(home, name, 'page.css'));
	const server = createServer((request, response) => {
		if (request.url === '/favicon.ico') {
			response.writeHead(204).end();
		} else if (request.url === '/page.iife.js') {
			response.writeHead(200, { 'content-type': types.js }).end(script);
		} else if (request.url === '/page.css') {
			response.writeHead(200, { 'content-type': types.css }).end(stylesheet);
		} else {
			response.writeHead(200, { 'content-type': 'text/html' }).end(shellDocument);
		}
	});
	await new Promise<void>((ready, reject) => {
		server.once('error', reject);
		server.listen(0, '127.0.0.1', ready);
	});
	const address = server.address();
	if (!address || typeof address === 'string') throw new Error('Shell fixture has no TCP address');
	return {
		origin: `http://127.0.0.1:${address.port}`,
		close: () =>
			new Promise<void>((closed) => {
				server.closeAllConnections();
				server.close(() => closed());
			})
	};
}

/**
 * Keeps what the screen shows as evidence of a state, for a run that asked for evidence. The
 * capture names the files the page was answered from, by their identity, and the revision a
 * verification is of; outside one it names a placeholder that claims no commit.
 */
export async function captureShell(
	page: Page,
	home: string,
	shown: {
		state: string;
		viewport: string;
		slot?: string;
		clip?: { x: number; y: number; width: number; height: number };
	}
): Promise<void> {
	if (!evidenceRequested()) return;
	const served = await new BuildIdentityService().identify(home);
	const revision = process.env.HARNESS_VERIFY_REVISION ?? '0'.repeat(40);
	await page.evaluate(() => document.fonts.ready.then(() => undefined));
	const bytes = await page.screenshot({
		fullPage: true,
		clip: shown.clip,
		animations: 'disabled',
		caret: 'hide'
	});
	const { state, viewport, slot = 'screens' } = shown;
	recordCapture(
		{
			evidence: slot,
			kind: 'screenshot',
			state,
			viewport,
			file: `${shown.state}-${shown.viewport}.png`,
			mediaType: 'image/png',
			provenance: 'actual-capture',
			...(shown.clip ? { clip: shown.clip } : {}),
			server: { buildId: served?.buildId ?? 'not-built', revision }
		},
		bytes
	);
}

export type { ShellPage } from './shellFixture.types';
