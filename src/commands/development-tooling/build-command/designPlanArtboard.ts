// @harness-uid u_kw7hf3onif
import { readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { captureLaunch } from './part-tester/captureText';
import type { RenderedItem } from './designCropCandidates.types';
import { EvidenceTreeAdapter } from '../../../adapters/verification-evidence/EvidenceTreeAdapter';
import { ExpectedCliError } from '../../../core/errors';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
/**
 * Under Bun (seen on 1.2.18), the first garbage collection after a browser was launched and
 * closed in this process makes the runtime lose a child command started in between: its exit is
 * never reported. Real builds stopped at this point with "EBADF: bad file descriptor,
 * epoll_ctl". Collect at once, before any child can start; running children are not touched.
 */
const settleRuntime = () => (globalThis as { Bun?: { gc(force: boolean): void } }).Bun?.gc(true);

export async function inspectPlanBoard<T>(
	root: string,
	html: string,
	run: (page: Page) => Promise<T>
) {
	const browser = await (await loadChromium(root)).launch(captureLaunch());
	try {
		const context = await browser.newContext({
			viewport: { width: 1440, height: 900 },
			javaScriptEnabled: false,
			serviceWorkers: 'block'
		});
		await context.route('**/*', (route) => route.abort());
		const page = await context.newPage();
		await page.setContent(html, { waitUntil: 'load' });
		return await run(page);
	} finally {
		await browser.close();
		settleRuntime();
	}
}
/** Shows one artboard at the size it declares (or desktop 1440x900), waits for fonts, and returns the viewport. */
export async function showArtboard(
	page: Page,
	html: string
): Promise<{ width: number; height: number }> {
	await page.setContent(html, { waitUntil: 'load' });
	const size = await page
		.locator('meta[name="artboard-size"]')
		.first()
		.getAttribute('content', { timeout: 1000 })
		.catch(() => null);
	const bounds = /^(\d{2,4})x(\d{2,4})$/i.exec(size ?? '');
	const viewport = bounds
		? { width: Number(bounds[1]), height: Number(bounds[2]) }
		: { width: 1440, height: 900 };
	await page.setViewportSize(viewport);
	await page.evaluate(() => globalThis.document.fonts.ready);
	await page.evaluate(markDialogLandmarks);
	return viewport;
}

/** Marks visual dialog landmarks for the planner without changing the saved artboard. */
function markDialogLandmarks() {
	const body = globalThis.document.body;
	const semantic = '[role="dialog"],[role="alertdialog"],dialog[open],[aria-modal="true"],.psheet';
	const visible = (element: Element) => element.checkVisibility({ checkOpacity: true });
	if (Array.from(body.querySelectorAll(semantic)).some(visible)) return;
	const frames = Array.from(body.querySelectorAll('section.drawer, div.sheet')).reverse();
	for (const frame of frames.filter(visible)) {
		const heading = Array.from(frame.children).find(
			(child) =>
				child.matches('header, .top, .bar') &&
				child.querySelector('h1,h2,[role="heading"]') &&
				child.querySelector('button[aria-label="Close" i]')
		);
		if (!heading) continue;
		frame.setAttribute('data-harness-landmark', 'dialog');
		heading.setAttribute('data-harness-landmark', 'dialog-header');
		return;
	}
}
/** Writes the exact rendered primary artboard HTML, viewport metadata, and element boxes for the part tester. */
export async function saveRenderedArtboard(
	run: string,
	source: { path: string; blob: string },
	primary: {
		html: string;
		viewport: { width: number; height: number };
		elements: RenderedItem[];
		picture: { file: string };
	}
) {
	const meta = {
		html: 'artboard-0.html',
		image: primary.picture.file,
		sourcePath: source.path,
		blob: source.blob,
		viewport: primary.viewport,
		elementIdScheme: 'body-document-order'
	};
	await writeFile(join(run, 'artboard-0.html'), primary.html);
	await writeFile(join(run, 'artboard-render.json'), JSON.stringify(meta, null, 2) + '\n');
	await writeFile(join(run, 'elements.json'), JSON.stringify(primary.elements, null, 2) + '\n');
}
export const planWorkflow = [
	{ step: 0, operation: 'Load approved design', executor: 'code' },
	{ step: 1, operation: 'Infer non-visual needs', executor: 'model' },
	{ step: 2, operation: 'Identify page sections', executor: 'model' },
	{ step: 3, operation: 'Compare shared designs', executor: 'model' },
	{
		step: 4,
		operation: 'Select design elements and crop their exact union',
		executor: 'text model and code'
	},
	{ step: 5, operation: 'Render tables', executor: 'code' },
	{
		step: 6,
		operation: 'Check picture content and final tables',
		executor: 'code and vision model'
	}
];

/** Publishes the generated plan directory onto refs/harness/build-plans/<commit>. */
export async function publishRun(root: string, run: string, imageFolder: string) {
	const store = new EvidenceTreeAdapter(root);
	const source = await store.git.run(['rev-parse', 'HEAD']);
	const names = await readdir(run);
	const files = names.map((name) => ({
		path: imageFolder + '/' + name,
		content: { file: join(run, name) }
	}));
	const commit = await store.commit({
		parents: [source],
		files,
		message: 'chore: publish command-generated design plan'
	});
	const ref = 'refs/harness/build-plans/' + commit;
	if (!(await store.advance(ref, commit, undefined)))
		throw new ExpectedCliError('Could not publish the generated plan evidence.');
	await writeFile(
		join(run, 'publication.json'),
		JSON.stringify({ source, commit, ref, imageFolder }, null, 2) + '\n'
	);
}
