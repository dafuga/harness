import { resolve } from 'node:path';
import { createServer, type ViteDevServer } from 'vite';
import { hasClass, nodeText, parseHtml, queryAll, queryOne, type HtmlNode } from './htmlQuery';
import { verifyLockedEvidence } from './lockedEvidence';
import type { LockedRow, NodeSsrCheck, RowShadowResult } from './shadowTypes';

export interface SsrHost {
	renderComponent(
		pkgDir: string,
		relSource: string,
		props: Record<string, unknown>
	): Promise<{ body: string; head: string }>;
	makeSnippet(pkgDir: string, html: string): Promise<unknown>;
	close(): Promise<void>;
}

type SsrCheckResult =
	| { status: 'pass'; observed: unknown }
	| { status: 'fail'; error: string }
	| { status: 'invalid'; error: string };

export function createSsrHost(repoRoot: string): SsrHost {
	const servers = new Map<string, ViteDevServer>();

	async function getServer(pkgDir: string): Promise<ViteDevServer> {
		const existing = servers.get(pkgDir);
		if (existing) return existing;
		const prev = process.cwd();
		process.chdir(resolve(repoRoot, pkgDir));
		try {
			const server = await createServer({
				server: { middlewareMode: true, watch: null },
				logLevel: 'silent'
			});
			servers.set(pkgDir, server);
			return server;
		} finally {
			process.chdir(prev);
		}
	}

	return {
		async renderComponent(pkgDir, relSource, props) {
			const server = await getServer(pkgDir);
			const { render } = await server.ssrLoadModule('svelte/server');
			const mod = await server.ssrLoadModule(relSource);
			return render(mod.default, { props });
		},
		async makeSnippet(pkgDir, html) {
			const server = await getServer(pkgDir);
			const { createRawSnippet } = await server.ssrLoadModule('svelte');
			return createRawSnippet(() => ({ render: () => html }));
		},
		async close() {
			for (const server of servers.values()) await server.close();
			servers.clear();
		}
	};
}

function evaluateSsrCheck(root: HtmlNode, check: NodeSsrCheck): SsrCheckResult {
	if (check.kind === 'count') {
		const actual = queryAll(root, check.selector).length;
		return actual === check.equals
			? { status: 'pass', observed: actual }
			: {
					status: 'fail',
					error: `${check.selector} count was ${actual}, expected ${check.equals}.`
				};
	}
	const el = queryOne(root, check.selector);
	if (!el)
		return { status: 'fail', error: `Missing element matching ${check.selector} in SSR output.` };
	if (check.kind === 'text') {
		if (check.equals === undefined) {
			return { status: 'invalid', error: 'SSR text check requires exact equals.' };
		}
		const actual = nodeText(el).trim();
		if (actual !== check.equals) {
			return {
				status: 'fail',
				error: `text was ${JSON.stringify(actual)}, expected ${JSON.stringify(check.equals)}.`
			};
		}
		return { status: 'pass', observed: actual };
	}
	if (check.kind === 'attr') {
		const actual = check.name in el.attrs ? el.attrs[check.name] : null;
		return actual === check.equals
			? { status: 'pass', observed: actual }
			: {
					status: 'fail',
					error: `attr ${check.name} was ${JSON.stringify(actual)}, expected ${JSON.stringify(check.equals)}.`
				};
	}
	if (check.kind === 'hasAttr') {
		const actual = check.name in el.attrs;
		return actual === check.equals
			? { status: 'pass', observed: actual }
			: {
					status: 'fail',
					error: `hasAttr(${check.name}) was ${actual}, expected ${check.equals}.`
				};
	}
	const actual = hasClass(el, check.name);
	return actual === check.equals
		? { status: 'pass', observed: actual }
		: { status: 'fail', error: `hasClass(${check.name}) was ${actual}, expected ${check.equals}.` };
}

class SsrTimeoutError extends Error {
	constructor(ms: number) {
		super(`SSR render timed out after ${ms}ms.`);
		this.name = 'TimeoutError';
	}
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const deadline = new Promise<never>((_resolve, reject) => {
		timer = setTimeout(() => reject(new SsrTimeoutError(ms)), ms);
	});
	try {
		return await Promise.race([promise, deadline]);
	} finally {
		clearTimeout(timer);
	}
}

export async function checkPlainNodeRenderRow(
	unitId: string,
	row: LockedRow,
	host: SsrHost,
	timeoutMs = 10_000
): Promise<RowShadowResult | null> {
	if ((row.evidence?.lane ?? 'node') !== 'node' || !row.ssr) return null;
	const caseId = row.caseId ?? 'unnamed';
	const spec = row.ssr;
	if (
		(!Array.isArray(spec.checks) || spec.checks.length === 0) &&
		row.evidence?.throws === undefined
	) {
		return {
			unitId,
			caseId,
			lane: 'node',
			verdict: 'not-expressible',
			stage: 'assertion',
			reason: 'Structured SSR check has no assertions.'
		};
	}
	const props: Record<string, unknown> = { ...(spec.props ?? {}) };
	const relPath = spec.componentFile.startsWith(spec.pkgDir + '/')
		? '/' + spec.componentFile.slice(spec.pkgDir.length + 1)
		: spec.componentFile;
	let out: { body: string; head: string };
	try {
		out = await withTimeout(
			(async () => {
				for (const [key, html] of Object.entries(spec.snippets ?? {})) {
					props[key] = await host.makeSnippet(spec.pkgDir, html);
				}
				return host.renderComponent(spec.pkgDir, relPath, props);
			})(),
			timeoutMs
		);
	} catch (err) {
		if (err instanceof SsrTimeoutError) {
			return {
				unitId,
				caseId,
				lane: 'node',
				verdict: 'timeout',
				stage: 'mount',
				reason: err.message
			};
		}
		const ev = verifyLockedEvidence([], err, row.evidence);
		return {
			unitId,
			caseId,
			lane: 'node',
			verdict: ev.ok ? 'proven' : ev.verdict,
			stage: ev.ok ? undefined : 'mount',
			reason: ev.ok ? 'ssr-check: thrown error matched locked throws.' : ev.reason
		};
	}
	const root = parseHtml(out.body);
	const observedValues: unknown[] = [];
	for (const check of spec.checks) {
		const res = evaluateSsrCheck(root, check);
		if (res.status !== 'pass') {
			const verdict = res.status === 'invalid' ? 'not-expressible' : 'refused';
			return { unitId, caseId, lane: 'node', verdict, stage: 'assertion', reason: res.error };
		}
		observedValues.push(res.observed);
	}
	const ev = verifyLockedEvidence(observedValues, undefined, row.evidence);
	if (!ev.ok) {
		return {
			unitId,
			caseId,
			lane: 'node',
			verdict: ev.verdict,
			stage: 'assertion',
			reason: ev.reason
		};
	}
	return {
		unitId,
		caseId,
		lane: 'node',
		verdict: 'proven',
		reason: `ssr-check: verified ${spec.checks.length} structured check(s) against locked evidence.`
	};
}
