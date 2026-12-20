// @harness-uid u_kw7hf3onif
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import { captureUiPart } from './factoryRunUiPartCapture';
import type { uiPartMount } from './factoryRunUiFixtureMount';
import { canRunWebReview } from './factoryRunUiPartHost';
import { uiStage, withUiResource } from './factoryRunUiStage';

const origin = 'https://candidate.invalid';
export async function renderPart(
	root: string,
	modules: Map<string, string>,
	part: string,
	{ fixture, mount, pageSlot }: Awaited<ReturnType<typeof uiPartMount>> & { pageSlot?: boolean }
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
					await uiStage('route-install', () =>
						context.route('**/*', (route) => {
							const url = new URL(route.request().url());
							const body = modules.get(url.pathname);
							if (url.origin !== origin || !body) {
								errors.add('request');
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
					page.on('pageerror', () => errors.add('render'));
					page.on('console', (message) => {
						if (message.type() === 'error') errors.add('console');
					});
					const shots = await captureUiPart(page, part, { fixture, pageSlot }, mount);
					if (errors.size)
						throw Object.assign(Error('Render or resource error'), { code: 'PART_REVIEW_FAILED' });
					return shots;
				}
			)
	);
}

// This entry runs in a disposable Bun process. Never let a stalled driver keep
// the receipt writer alive, and never serialize raw Playwright or candidate errors.
async function main() {
	try {
		const { root, modules, part, mounted } = await Bun.stdin.json();
		if (!(await canRunWebReview(part))) throw Error();
		const shots = await renderPart(root, new Map(modules), part, mounted);
		return { shots: shots.map((s) => ({ ...s, bytes: s.bytes.toString('base64') })) };
	} catch (error) {
		const failure = error as Error & { code?: string; stage?: string };
		if (failure.code === 'PART_REVIEW_FAILED')
			return { error: failure.message, stage: failure.stage };
		return { error: 'UI part verification failed' };
	}
}
if (import.meta.main)
	void main()
		.then((result) => Bun.write(Bun.stdout, JSON.stringify(result)))
		.then(() => process.exit(0));
