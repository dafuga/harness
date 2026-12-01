// @harness-uid u_h2cj5iwl23
import { existsSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { once } from 'node:events';
import { basename, resolve, sep } from 'node:path';
import { chromium, type Page } from 'playwright';
import { createServer, searchForWorkspaceRoot, type Connect } from 'vite';
import { printRendered } from './browserRendered';

/** Function props that return, resolve or reject, child content as HTML, two-way props, the starting address. */
type MountOptions = {
	returns?: Record<string, unknown>;
	resolves?: Record<string, unknown>;
	rejects?: Record<string, string>;
	snippets?: Record<string, string>;
	bindings?: string[];
	path?: string;
};
type BrowserFixture = {
	page: Page;
	mount: (
		file: string,
		props?: Record<string, unknown>,
		callbacks?: string[],
		options?: MountOptions
	) => Promise<void>;
};
const mountScript = '/__contract_case_mount.js';
const observedActions = ['click', 'input', 'change', 'keydown', 'submit', 'pointerdown', 'drop'];

/** `renderOnly` is set by the step builder for a row that only reads what a mount drew. */
export async function browserCase(
	run: (fixture: BrowserFixture) => Promise<void>,
	options: { renderOnly?: boolean } = {}
): Promise<void> {
	const workspace = process.cwd();
	// Vite's page client always opens a socket. Serving it from this case's own port keeps cases
	// that run at the same time off Vite's one fixed default port, where they failed each other.
	let serve: Connect.Server | undefined;
	const http = createHttpServer((request, response) => serve?.(request, response));
	const server = await createServer({
		root: workspace,
		server: {
			middlewareMode: true,
			watch: null,
			hmr: { server: http },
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
	serve = server.middlewares;
	try {
		http.listen(0, '127.0.0.1');
		await once(http, 'listening');
		const address = http.address();
		if (!address || typeof address === 'string') throw new Error('No contract browser address');
		await runInBrowser(run, workspace, 'http://127.0.0.1:' + address.port, options.renderOnly);
	} finally {
		http.closeAllConnections();
		if (http.listening) await new Promise<void>((done) => http.close(() => done()));
		await server.close();
	}
}

async function runInBrowser(
	run: (fixture: BrowserFixture) => Promise<void>,
	workspace: string,
	url: string,
	renderOnly = false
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
		page.setDefaultTimeout(4_000);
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
		try {
			await run({
				page,
				mount: (file, props = {}, callbacks = [], options = {}) =>
					mount(page, workspace, url, file, { props, callbacks, ...options })
			});
		} catch (error) {
			await printRendered(page);
			throw error;
		}
		const acted = () => page.evaluate(() => Boolean((globalThis as any).__contractTrustedActions));
		if (!renderOnly && !(await acted()))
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
	input: MountOptions & { props: Record<string, unknown>; callbacks: string[] }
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
	if (input.path) await page.evaluate((path) => history.replaceState(null, '', path), input.path);
	await page.evaluate(
		async (input) => {
			await (globalThis as any).__contractMount(input);
		},
		{ file: '/@fs' + component, ...input }
	);
}

const mountSource = `
import {mount, tick} from 'svelte';
import {SvelteMap} from 'svelte/reactivity';
globalThis.contractCalls = {};
globalThis.contractBound = {};
const bound = new SvelteMap();
const place = (props, path, value) => {
  const keys = path.split('.');
  let owner = props;
  for (const key of keys.slice(0, -1)) owner = owner[key] ??= {};
  owner[keys.at(-1)] = value;
};
globalThis.__contractMount = async ({file, props, callbacks, returns = {}, resolves = {}, rejects = {}, snippets = {}, bindings = []}) => {
  const {default: Component} = await import(/* @vite-ignore */ file);
  const answers = [returns, resolves, rejects].flatMap((given) => Object.keys(given));
  for (const name of new Set([...callbacks, ...answers])) {
    globalThis.contractCalls[name] = [];
    place(props, name, (...args) => {
      const safe = args.map((arg) => arg instanceof Event ? {type: arg.type, defaultPrevented: arg.defaultPrevented} : arg);
      globalThis.contractCalls[name].push(safe);
      if (name in rejects) return Promise.reject(new Error(rejects[name]));
      return name in resolves ? Promise.resolve(resolves[name]) : returns[name];
    });
  }
  for (const [name, html] of Object.entries(snippets))
    place(props, name, (anchor, ...given) => {
      const holder = document.createElement('template');
      holder.innerHTML = html;
      for (const element of holder.content.querySelectorAll('[data-contract-call]'))
        element.addEventListener('click', () => {
          const args = JSON.parse(element.dataset.contractArgs ?? '[]');
          const sent = args.map((arg) => arg === '$element' ? element : arg ?? undefined);
          given[0]?.()[element.dataset.contractCall](...sent);
        });
      anchor.before(holder.content);
    });
  for (const name of new Set([...Object.keys(props), ...bindings])) {
    const record = bindings.includes(name);
    const set = (value) => { bound.set(name, value); if (record) globalThis.contractBound[name] = value; };
    set(props[name]);
    Object.defineProperty(props, name, {enumerable: true, get: () => bound.get(name), ...(record ? {set} : {})});
  }
  globalThis.contractSetProp = async (path, value) => {
    const [top, ...rest] = path.split('.');
    const copy = (node, keys) => keys.length ? {...node, [keys[0]]: copy(node?.[keys[0]], keys.slice(1))} : value;
    bound.set(top, copy(bound.get(top), rest));
    await tick();
  };
  mount(Component, {target: document.querySelector('#contract-target'), props});
  await tick();
};
`;
