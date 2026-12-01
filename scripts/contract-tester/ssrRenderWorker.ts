// Child process for the SSR shadow lane. The parent kills it on a deadline, so a component that
// loops synchronously cannot stall the run. Protocol: one JSON request per stdin line; each
// response is one stdout line prefixed with SSR_RESPONSE_MARKER (other output is ignored).
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { createServer, type ViteDevServer } from 'vite';
import { builtinErrorClass, type CheckedErrorShape } from './lockedEvidence';

export const SSR_RESPONSE_MARKER = '\u0001harness-ssr\u0001';

export interface SsrWorkerRequest {
	id: number;
	op: 'load' | 'render';
	pkgDir: string;
	componentFile: string;
	props?: Record<string, unknown>;
	snippets?: Record<string, string>;
	throwsName?: string | null;
}

export type SsrWorkerResponse =
	| { id: number; ok: true; body?: string; head?: string }
	| { id: number; ok: false; error: CheckedErrorShape };

const servers = new Map<string, ViteDevServer>();

async function getServer(repoRoot: string, pkgDir: string): Promise<ViteDevServer> {
	const existing = servers.get(pkgDir);
	if (existing) return existing;
	process.chdir(resolve(repoRoot, pkgDir));
	const server = await createServer({
		server: { middlewareMode: true, watch: null },
		logLevel: 'silent'
	});
	servers.set(pkgDir, server);
	return server;
}

function checkedError(
	err: unknown,
	throwsName: string | null | undefined,
	mod: Record<string, unknown> | undefined
): CheckedErrorShape {
	const rec = (typeof err === 'object' && err !== null ? err : {}) as Record<string, unknown>;
	let classMatched: boolean | null = null;
	if (throwsName) {
		const ctor = mod?.[throwsName] ?? builtinErrorClass(throwsName);
		if (typeof ctor === 'function' && typeof err === 'object' && err !== null) {
			classMatched = Object.getPrototypeOf(err) === ctor.prototype;
		} else if (typeof err !== 'object' || err === null) classMatched = false;
	}
	return {
		checkedError: true,
		name: typeof rec.name === 'string' ? rec.name : '',
		message: typeof rec.message === 'string' ? rec.message : String(err),
		...(rec.code !== undefined ? { code: rec.code } : {}),
		classMatched
	};
}

async function handle(repoRoot: string, req: SsrWorkerRequest): Promise<SsrWorkerResponse> {
	let mod: Record<string, unknown> | undefined;
	try {
		const server = await getServer(repoRoot, req.pkgDir);
		mod = await server.ssrLoadModule(req.componentFile);
		if (req.op === 'load') return { id: req.id, ok: true };
		const { render } = await server.ssrLoadModule('svelte/server');
		const { createRawSnippet } = await server.ssrLoadModule('svelte');
		const props: Record<string, unknown> = { ...(req.props ?? {}) };
		for (const [key, html] of Object.entries(req.snippets ?? {})) {
			props[key] = createRawSnippet(() => ({ render: () => html }));
		}
		const out = render(mod.default, { props }) as { body: string; head: string };
		return { id: req.id, ok: true, body: out.body, head: out.head };
	} catch (err) {
		return { id: req.id, ok: false, error: checkedError(err, req.throwsName, mod) };
	}
}

async function main(): Promise<void> {
	const repoRoot = process.argv[2];
	const lines = createInterface({ input: process.stdin });
	for await (const line of lines) {
		if (!line.trim()) continue;
		const response = await handle(repoRoot, JSON.parse(line) as SsrWorkerRequest);
		process.stdout.write(`${SSR_RESPONSE_MARKER}${JSON.stringify(response)}\n`);
	}
	for (const server of servers.values()) await server.close();
	process.exit(0);
}

if (import.meta.main) await main();
