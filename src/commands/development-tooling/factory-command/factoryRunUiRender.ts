// @harness-uid u_kw7hf3onif
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import { captureUiPart } from './factoryRunUiPartCapture';
import type { ViewportDesignSpecs } from './factoryRunUiDesignSpecs';
import type { uiPartMount } from './factoryRunUiFixtureMount';
import { isUiPartTesterHost } from './factoryRunUiPartHost';
import { uiStage, withUiResource } from './factoryRunUiStage';

import { redactUiPartTransportText } from './factoryRunUiPartTransportExecute';

const origin = 'https://candidate.invalid';
export async function renderPart(
	root: string,
	modules: Map<string, string>,
	part: string,
	{ fixture, mount, allowEmpty }: Awaited<ReturnType<typeof uiPartMount>>,
	state = 'default',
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
					try {
						const shots = await captureUiPart(
							page,
							part,
							fixture,
							mount,
							state,
							(vp) => {
								currentViewport = vp;
							},
							Boolean(allowEmpty),
							designSpecs
						);
						if (errors.size) {
							const summary = details.join('; ');
							throw Object.assign(
								Error(`Render or resource error (state="${state}", viewport=${currentViewport}): ${summary}`),
								{ code: 'PART_REVIEW_FAILED', stage: 'render', failedShots: shots }
							);
						}
						return shots;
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
							throw Object.assign(
								Error(`${error.message} [${details.join('; ')}]`),
								{
									code: 'PART_REVIEW_FAILED',
									stage: (error as { stage?: string }).stage ?? 'render',
									...(failedShots ? { failedShots } : {})
								}
							);
						}
						throw error;
					}
				}
			)
	);
}

// This entry runs in a disposable Bun process. Never let a stalled driver keep
// the receipt writer alive, and never serialize raw Playwright or candidate errors.
async function main() {
	try {
		if (!isUiPartTesterHost()) throw Error();
		const { root, modules, part, mounted, state, designSpecs } = await Bun.stdin.json();
		const shots = await renderPart(root, new Map(modules), part, mounted, state, designSpecs);
		return { shots: shots.map((s) => ({ ...s, bytes: s.bytes.toString('base64') })) };
	} catch (error) {
		const failure = error as Error & {
			code?: string;
			stage?: string;
			failedShots?: Array<{ width: number; height: number; bytes: Buffer; sha256: string }>;
		};
		const failedShots = Array.isArray(failure.failedShots)
			? failure.failedShots.map((s) => ({ ...s, bytes: s.bytes.toString('base64') }))
			: undefined;
		if (failure.code === 'PART_REVIEW_FAILED')
			return { error: failure.message.slice(0, 500), stage: failure.stage, ...(failedShots ? { failedShots } : {}) };
		return { error: 'UI part verification failed', ...(failedShots ? { failedShots } : {}) };
	}
}
if (import.meta.main) {
	await Bun.write(Bun.stdout, JSON.stringify(await main()));
	process.exit(0);
}
