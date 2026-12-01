import { once } from 'node:events';
import { createServer as createHttpServer, type Server } from 'node:http';
import { resolve } from 'node:path';
import type { Page } from 'playwright';
import { createServer, searchForWorkspaceRoot, type Connect, type ViteDevServer } from 'vite';
import { MOUNT_SCRIPT, MOUNT_SOURCE, OBSERVED_ACTIONS } from './browserRowMountSource';
import type { BrowserRowSpec } from './browserRowTypes';

export interface ServerEntry {
	http: Server;
	vite: ViteDevServer;
	url: string;
}

export async function startPackageServer(repoRoot: string, pkgDir: string): Promise<ServerEntry> {
	const workspace = resolve(repoRoot, pkgDir);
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
				hmr: { server: http },
				fs: { allow: [repoRoot, workspace, searchForWorkspaceRoot(workspace)] }
			},
			appType: 'custom',
			plugins: [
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

export async function initTrustedTracking(page: Page): Promise<void> {
	await page.addInitScript((events) => {
		for (const name of events) {
			document.addEventListener(
				name,
				(ev) => {
					if (ev.isTrusted) {
						const g = globalThis as Record<string, number>;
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
