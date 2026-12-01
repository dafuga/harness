// Child process for the SSR shadow lane. The parent kills it on a deadline, so a component that
// loops synchronously cannot stall the run. Protocol: one JSON request per stdin line; each
// response is one stdout line prefixed with SSR_RESPONSE_MARKER (other output is ignored).
import { createInterface } from 'node:readline';
import type { ViteDevServer } from 'vite';
import { builtinErrorClass } from './lockedEvidence';
import type { CheckedErrorShape } from './lockedEvidence.types';
import { closeServers, releaseIsolated, serverFor } from './ssrServers';
import { loadBuilders, standInProps } from './ssrStandIns';
import { StandInGap } from './standInSchema';
import type { Placed, StandInFault } from './standIns.types';
import type { SsrWorkerRequest, SsrWorkerResponse } from './ssrRenderWorker.types';

export const SSR_RESPONSE_MARKER = '\u0001harness-ssr\u0001';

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

/** A failure caused by the row's stand-in data, which is reported instead of being judged. */
function setupFault(err: unknown, faults: string[]): StandInFault | null {
	if (faults.length) return { verdict: 'contract-defect', reason: `Cannot use ${faults[0]}` };
	if (!(err instanceof StandInGap)) return null;
	return { verdict: err.verdict, reason: `Cannot use ${err.message}` };
}

async function renderComponent(
	server: ViteDevServer,
	component: unknown,
	req: SsrWorkerRequest,
	builders: Placed[]
): Promise<{ body: string; head: string }> {
	const { render } = await server.ssrLoadModule('svelte/server');
	const { createRawSnippet } = await server.ssrLoadModule('svelte');
	const given = req.props ?? {};
	const props = req.standIns ? standInProps(given, req.standIns, builders) : { ...given };
	for (const [key, html] of Object.entries(req.snippets ?? {})) {
		props[key] = createRawSnippet(() => ({ render: () => html }));
	}
	return render(component, { props }) as { body: string; head: string };
}

async function handle(repoRoot: string, req: SsrWorkerRequest): Promise<SsrWorkerResponse> {
	let mod: Record<string, unknown> | undefined;
	let faults: string[] = [];
	let done = req.op === 'render';
	try {
		const row = await serverFor(repoRoot, req);
		faults = row.faults;
		mod = await row.server.ssrLoadModule(req.componentFile);
		const builders = await loadBuilders(row.server, req.standIns?.builds ?? []);
		if (req.op === 'load') return { id: req.id, ok: true };
		const out = await renderComponent(row.server, mod.default, req, builders);
		// An import the stand-in does not provide is the row's fault even when the render went on.
		const setup = setupFault(undefined, faults);
		if (setup) return { id: req.id, ok: false, setup };
		return { id: req.id, ok: true, body: out.body, head: out.head };
	} catch (err) {
		done = true;
		const setup = setupFault(err, faults);
		if (setup) return { id: req.id, ok: false, setup };
		return { id: req.id, ok: false, error: checkedError(err, req.throwsName, mod) };
	} finally {
		if (done) await releaseIsolated();
	}
}

async function main(): Promise<void> {
	const repoRoot = process.argv[2];
	// A stand-in that rejects and is never awaited must not end the worker.
	process.on('unhandledRejection', () => {});
	const lines = createInterface({ input: process.stdin });
	for await (const line of lines) {
		if (!line.trim()) continue;
		const response = await handle(repoRoot, JSON.parse(line) as SsrWorkerRequest);
		process.stdout.write(`${SSR_RESPONSE_MARKER}${JSON.stringify(response)}\n`);
	}
	await closeServers();
	process.exit(0);
}

if (import.meta.main) await main();
