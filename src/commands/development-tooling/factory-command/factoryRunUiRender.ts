// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import { captureUiPart } from './factoryRunUiPartCapture';
import type { ViewportDesignSpecs } from './factoryRunUiDesignSpecs';
import type { UiFilterRule } from './uiWiringFilterRules';
import type { uiPartMount } from './factoryRunUiFixtureMount';
import { isUiPartTesterHost } from './factoryRunUiPartHost';
import { uiStage, withUiResource } from './factoryRunUiStage';

import { redactUiPartTransportText } from './factoryRunUiPartTransportExecute';

const origin = 'https://candidate.invalid';

export type UiRenderStateMount = {
	state: string;
	mounted: Awaited<ReturnType<typeof uiPartMount>> & {
		filterRule?: UiFilterRule;
		filterRules?: readonly UiFilterRule[];
	};
};

export async function renderPartStates(
	root: string,
	modules: Map<string, string>,
	part: string,
	stateMounts: readonly UiRenderStateMount[],
	designSpecs?: ViewportDesignSpecs
) {
	const chromium = await uiStage('browser-load', () => loadChromium(root));
	return withUiResource(
		'browser',
		() => chromium.launch({ chromiumSandbox: true }),
		(browser) =>
			withUiResource(
				'context',
				() => browser.newContext({ offline: true, serviceWorkers: 'block' }),
				async (context) => {
					const errors = new Set<string>();
					const details: string[] = [];
					let currentViewport = 'init';
					const record = (kind: string, detail: string) => {
						errors.add(kind);
						if (details.length < 3) {
							const clean = redactUiPartTransportText(detail).slice(0, 120);
							details.push(`${kind}@${currentViewport}: ${clean}`);
						}
					};
					await uiStage('route-install', () =>
						context.route('**/*', (route) => {
							const url = new URL(route.request().url());
							if (url.origin === origin) {
								const previewMatch =
									/^\/part-previews\/((?:[a-f0-9]{12}-(?:thumb|full)|sample-[a-z0-9-]+)\.webp)$/.exec(
										url.pathname
									);
								if (previewMatch) {
									const assetPath = join(root, 'packages/hub/static/part-previews', previewMatch[1]);
									if (existsSync(assetPath)) {
										return route.fulfill({ contentType: 'image/webp', body: readFileSync(assetPath) });
									}
								}
							}
							const body = modules.get(url.pathname);
							if (url.origin !== origin || !body) {
								record('request', url.origin === origin ? url.pathname : 'external');
								return route.abort();
							}
							const contentType =
								url.pathname === '/' ? 'text/html; charset=utf-8' : 'text/javascript';
							return route.fulfill({ contentType, body });
						})
					);
					const page = await uiStage(
						'page-open',
						() => context.newPage(),
						20000,
						(late) => late.close()
					);
					page.on('pageerror', (err) => record('pageerror', err?.message || String(err)));
					page.on('console', (message) => {
						if (message.type() === 'error') record('console', message.text());
					});
					const results: Array<{
						state: string;
						shots: Awaited<ReturnType<typeof captureUiPart>>;
					}> = [];
					for (const { state, mounted } of stateMounts) {
						errors.clear();
						details.length = 0;
						currentViewport = 'init';
						if (typeof mounted.entry === 'string' && mounted.entry) {
							modules.set('/mount.js', mounted.entry);
						}
						try {
							const shots = await captureUiPart(
								page,
								part,
								mounted.fixture,
								'mount' in mounted ? mounted.mount : undefined,
								state,
								(vp) => {
									currentViewport = vp;
								},
								'allowEmpty' in mounted ? Boolean(mounted.allowEmpty) : false,
								designSpecs,
								'reach' in mounted ? mounted.reach : undefined,
								mounted.filterRule,
								mounted.filterRules
							);
							if (errors.size) {
								const summary = details.join('; ');
								throw Object.assign(
									Error(
										`Render or resource error (state="${state}", viewport=${currentViewport}): ${summary}`
									),
									{ code: 'PART_REVIEW_FAILED', stage: 'render', failedShots: shots, failedState: state }
								);
							}
							results.push({ state, shots });
						} catch (error) {
							if (
								error instanceof Error &&
								(error as { code?: string }).code === 'PART_REVIEW_FAILED' &&
								details.length &&
								!error.message.includes('pageerror@') &&
								!error.message.includes('console@') &&
								!error.message.includes('request@')
							) {
								const failedShots = (error as { failedShots?: unknown }).failedShots;
								throw Object.assign(Error(`${error.message} [${details.join('; ')}]`), {
									code: 'PART_REVIEW_FAILED',
									stage: (error as { stage?: string }).stage ?? 'render',
									failedState: state,
									...(failedShots ? { failedShots } : {})
								});
							}
							if (error instanceof Error && !('failedState' in error)) {
								Object.assign(error, { failedState: state });
							}
							throw error;
						}
					}
					return results;
				}
			)
	);
}

export async function renderPart(
	root: string,
	modules: Map<string, string>,
	part: string,
	mounted: Awaited<ReturnType<typeof uiPartMount>> & {
		filterRule?: UiFilterRule;
		filterRules?: readonly UiFilterRule[];
	},
	state = 'default',
	designSpecs?: ViewportDesignSpecs
) {
	const [first] = await renderPartStates(root, modules, part, [{ state, mounted }], designSpecs);
	return first.shots;
}

// This entry runs in a disposable Bun process. Never let a stalled driver keep
// the receipt writer alive, and never serialize raw Playwright or candidate errors.
type RawWorkerShot = {
	width: number;
	height: number;
	bytes: Buffer;
	sha256: string;
	fullPage?: { width: number; height: number; bytes: Buffer; sha256: string };
};

export function serializeWorkerShot(s: RawWorkerShot) {
	return {
		width: s.width,
		height: s.height,
		sha256: s.sha256,
		bytes: s.bytes.toString('base64'),
		...(s.fullPage
			? { fullPage: { ...s.fullPage, bytes: s.fullPage.bytes.toString('base64') } }
			: {})
	};
}

function parseIoDirArg(argv: string[]): string | undefined {
	const idx = argv.indexOf('--io-dir');
	return idx >= 0 && typeof argv[idx + 1] === 'string' && argv[idx + 1].length > 0
		? argv[idx + 1]
		: undefined;
}

function readWorkerRequestFromDir(ioDir: string): Record<string, unknown> {
	const metaPath = join(ioDir, 'request.meta.json');
	const reqPath = join(ioDir, 'request.json');
	const meta = JSON.parse(readFileSync(metaPath, 'utf8')) as { bytes?: unknown; sha256?: unknown };
	const raw = readFileSync(reqPath);
	if (typeof meta.bytes !== 'number' || raw.byteLength !== meta.bytes) {
		throw Object.assign(
			new Error(`Worker request truncated: expected ${String(meta.bytes)} bytes, got ${raw.byteLength}`),
			{ code: 'PART_REVIEW_FAILED', stage: 'render' }
		);
	}
	const actualSha = createHash('sha256').update(raw).digest('hex');
	if (typeof meta.sha256 !== 'string' || actualSha !== meta.sha256) {
		throw Object.assign(
			new Error(`Worker request sha256 mismatch: expected ${String(meta.sha256)}, got ${actualSha}`),
			{ code: 'PART_REVIEW_FAILED', stage: 'render' }
		);
	}
	return JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
}

async function main(ioDir?: string) {
	try {
		if (!isUiPartTesterHost()) throw Error();
		const payload = ioDir ? readWorkerRequestFromDir(ioDir) : await Bun.stdin.json();
		const { root, modules, part, mounted, state, stateMounts, designSpecs } = payload as Record<string, any>;
		if (Array.isArray(stateMounts)) {
			const results = await renderPartStates(root, new Map(modules), part, stateMounts, designSpecs);
			return {
				stateShots: results.map((entry) => ({
					state: entry.state,
					shots: entry.shots.map(serializeWorkerShot)
				}))
			};
		}
		const shots = await renderPart(root, new Map(modules), part, mounted, state, designSpecs);
		return { shots: shots.map(serializeWorkerShot) };
	} catch (error) {
		const failure = error as Error & {
			code?: string;
			stage?: string;
			failedState?: string;
			failedShots?: RawWorkerShot[];
		};
		const failedShots = Array.isArray(failure.failedShots)
			? failure.failedShots.map(serializeWorkerShot)
			: undefined;
		if (failure.code === 'PART_REVIEW_FAILED')
			return {
				error: failure.message.slice(0, 1800),
				stage: failure.stage,
				...(failure.failedState ? { failedState: failure.failedState } : {}),
				...(failedShots ? { failedShots } : {})
			};
		return {
			error: 'UI part verification failed',
			...(failure.failedState ? { failedState: failure.failedState } : {}),
			...(failedShots ? { failedShots } : {})
		};
	}
}
if (import.meta.main) {
	const ioDir = parseIoDirArg(process.argv.slice(2));
	const out = JSON.stringify(await main(ioDir));
	if (ioDir) {
		const buf = Buffer.from(out, 'utf8');
		const sha = createHash('sha256').update(buf).digest('hex');
		writeFileSync(join(ioDir, 'response.json'), buf, { mode: 0o600 });
		writeFileSync(
			join(ioDir, 'response.meta.json'),
			JSON.stringify({ bytes: buf.byteLength, sha256: sha }),
			{ mode: 0o600 }
		);
	} else {
		await Bun.write(Bun.stdout, out);
	}
	process.exit(0);
}
