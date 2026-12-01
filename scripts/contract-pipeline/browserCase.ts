// @harness-uid u_h2cj5iwl23
import { existsSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { once } from 'node:events';
import { basename, resolve, sep } from 'node:path';
import { chromium, type Page } from 'playwright';
import { createServer, searchForWorkspaceRoot } from 'vite';

type BrowserFixture = {
	page: Page;
	mount: (file: string, props?: Record<string, unknown>, callbacks?: string[]) => Promise<void>;
};
const mountScript = '/__contract_case_mount.js';
const observedActions = ['click', 'input', 'change', 'keydown', 'submit', 'pointerdown', 'drop'];

export async function browserCase(run: (fixture: BrowserFixture) => Promise<void>): Promise<void> {
	const workspace = process.cwd();
	const server = await createServer({
		root: workspace,
		server: {
			middlewareMode: true,
			watch: null,
			hmr: false,
			fs: { allow: [workspace, searchForWorkspaceRoot(workspace)] }
		},
		appType: 'custom',
		plugins: [
			{
				name: 'harness-contract-browser',
				configureServer({ middlewares }) {
					middlewares.use('/__contract_case', (_request, response) => {
						response.setHeader('Content-Type', 'text/html');
						response.end(
							'<!doctype html><meta charset="utf-8"><main id="contract-target"></main>' +
								'<script type="module" src="' +
								mountScript +
								'"></script>'
						);
					});
				},
				resolveId: (id) => (id === mountScript ? id : undefined),
				load: (id) => (id === mountScript ? mountSource : undefined)
			}
		]
	});
	const http = createHttpServer(server.middlewares);
	try {
		http.listen(0, '127.0.0.1');
		await once(http, 'listening');
		const address = http.address();
		if (!address || typeof address === 'string') throw new Error('No contract browser address');
		await runInBrowser(run, workspace, 'http://127.0.0.1:' + address.port);
	} finally {
		http.closeAllConnections();
		if (http.listening) await new Promise<void>((done) => http.close(() => done()));
		await server.close();
	}
}

async function runInBrowser(
	run: (fixture: BrowserFixture) => Promise<void>,
	workspace: string,
	url: string
) {
	const libraryPath = process.env.HARNESS_BROWSER_LIBRARY_PATH;
	const browser = await chromium.launch(
		libraryPath
			? {
					env: {
						...process.env,
						LD_LIBRARY_PATH:
							libraryPath + (process.env.LD_LIBRARY_PATH ? ':' + process.env.LD_LIBRARY_PATH : '')
					}
				}
			: undefined
	);
	try {
		const page = await browser.newPage();
		const errors: string[] = [];
		page.setDefaultTimeout(8_000);
		page.on('pageerror', (error) => errors.push(error.message));

		await page.addInitScript((events) => {
			for (const name of events)
				document.addEventListener(
					name,
					(event) => {
						if (event.isTrusted)
							(globalThis as any).__contractTrustedActions =
								((globalThis as any).__contractTrustedActions ?? 0) + 1;
					},
					true
				);
		}, observedActions);
		await run({
			page,
			mount: (file, props = {}, callbacks = []) =>
				mount(page, workspace, url, file, props, callbacks)
		});
		if (!(await page.evaluate(() => Boolean((globalThis as any).__contractTrustedActions))))
			throw new Error('Contract browser case executed no trusted user action.');
		if (errors.length) throw new Error('Contract browser page error: ' + errors.join('\n'));
	} finally {
		await browser.close();
	}
}

async function mount(
	page: Page,
	workspace: string,
	url: string,
	file: string,
	props: Record<string, unknown>,
	callbacks: string[]
) {
	const component = resolve(workspace, file);
	if (
		!component.startsWith(workspace + sep) ||
		!component.endsWith('.svelte') ||
		!existsSync(component)
	)
		throw new Error('Mount the real workspace .svelte component, got: ' + basename(file));
	await page.goto(url + '/__contract_case');
	await page.waitForFunction(() => typeof (globalThis as any).__contractMount === 'function');
	await page.evaluate(
		async (input) => {
			await (globalThis as any).__contractMount(input);
		},
		{ file: '/@fs' + component, props, callbacks }
	);
}

const mountSource = `
import {mount, tick} from 'svelte';
globalThis.contractCalls = {};
globalThis.__contractMount = async ({file, props, callbacks}) => {
  const {default: Component} = await import(/* @vite-ignore */ file);
  for (const name of callbacks) {
    globalThis.contractCalls[name] = [];
    props[name] = (...args) => {
      const safe = args.map((arg) => arg instanceof Event ? {type: arg.type, defaultPrevented: arg.defaultPrevented} : arg);
      globalThis.contractCalls[name].push(safe);
    };
  }
  mount(Component, {target: document.querySelector('#contract-target'), props});
  await tick();
};
`;
