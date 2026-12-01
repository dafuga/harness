import { once } from 'node:events';
import { createServer as createHttpServer, type Server } from 'node:http';
import { dirname, resolve } from 'node:path';
import type { Page } from 'playwright';
import {
	createServer,
	searchForWorkspaceRoot,
	type Connect,
	type Plugin,
	type ViteDevServer
} from 'vite';
import { captureErrorsInPage } from './browserRowErrors';
import { MOUNT_SCRIPT, MOUNT_SOURCE, OBSERVED_ACTIONS } from './browserRowMountSource';
import type { BrowserRowSpec } from './browserRowTypes';
import type { ServerEntry } from './browserRowLane.types';
import { STAND_IN_RUNTIME } from './standInVitePlugin';
export type { ServerEntry } from './browserRowLane.types';

/** `standIns` are the module stand-in plugins of the one row a server of its own is started for. */
export async function startPackageServer(
	repoRoot: string,
	pkgDir: string,
	standIns: Plugin[] = []
): Promise<ServerEntry> {
	const workspace = resolve(repoRoot, pkgDir);
	const allow = [repoRoot, workspace, searchForWorkspaceRoot(workspace), dirname(STAND_IN_RUNTIME)];
	let serve: Connect.Server | undefined;
	const http = createHttpServer((req, res) => serve?.(req, res));
	const prev = process.cwd();
	process.chdir(workspace);
	let vite: ViteDevServer;
	try {
		vite = await createServer({
			root: workspace,
			logLevel: 'silent',
			server: {
				middlewareMode: true,
				watch: null,
				hmr: false,
				fs: { allow }
			},
			appType: 'custom',
			plugins: [
				...standIns,
				{
					name: 'harness-contract-browser-row',
					configureServer({ middlewares }) {
						middlewares.use('/__contract_case', (_req, res) => {
							res.setHeader('Content-Type', 'text/html');
							res.end(
								'<!doctype html><meta charset="utf-8"><main id="contract-target"></main>' +
									`<script type="module" src="${MOUNT_SCRIPT}"></script>`
							);
						});
					},
					resolveId: (id) => (id === MOUNT_SCRIPT ? id : undefined),
					load: (id) => (id === MOUNT_SCRIPT ? MOUNT_SOURCE : undefined)
				}
			]
		});
	} finally {
		process.chdir(prev);
	}
	serve = vite.middlewares;
	http.listen(0, '127.0.0.1');
	await once(http, 'listening');
	const addr = http.address();
	if (!addr || typeof addr === 'string') throw new Error('Failed to bind browser row server.');
	return { http, vite, url: `http://127.0.0.1:${addr.port}` };
}

export async function closeServerEntry(entry: ServerEntry): Promise<void> {
	entry.http.closeAllConnections();
	if (entry.http.listening) await new Promise<void>((done) => entry.http.close(() => done()));
	await entry.vite.close();
}

/**
 * Svelte CSS modules pull in Vite's client, whose HMR socket has no server here (hmr is off) and
 * rejects with "WebSocket closed without opened". That is tester noise, not a module page error,
 * so only the `vite-hmr` socket is replaced by one that never opens; other sockets are untouched.
 */
async function silenceViteHmrSocket(page: Page): Promise<void> {
	await page.addInitScript(() => {
		const Real = globalThis.WebSocket;
		class Unopened extends EventTarget {
			readyState = 0;
			send() {}
			close() {}
		}
		globalThis.WebSocket = new Proxy(Real, {
			construct: (target, args: [string, string | string[] | undefined]) =>
				args[1] === 'vite-hmr' ? new Unopened() : new target(...args)
		});
	});
}

export async function initTrustedTracking(page: Page): Promise<void> {
	await silenceViteHmrSocket(page);
	await captureErrorsInPage(page);
	await page.addInitScript((events) => {
		for (const name of events) {
			document.addEventListener(
				name,
				(ev) => {
					if (ev.isTrusted) {
						const g = globalThis as unknown as Record<string, number>;
						g.__contractTrustedActions = (g.__contractTrustedActions ?? 0) + 1;
					}
				},
				true
			);
		}
	}, OBSERVED_ACTIONS);
}

export async function setupRoutes(page: Page, spec: BrowserRowSpec): Promise<void> {
	for (const route of spec.routes ?? []) {
		await page.route(route.urlPattern, async (handled) => {
			if (route.method && handled.request().method() !== route.method) {
				await handled.fallback();
				return;
			}
			if (route.neverResolve) return;
			await handled.fulfill({
				status: route.status ?? 200,
				contentType: 'application/json',
				body: JSON.stringify(route.body ?? {})
			});
		});
	}
}
