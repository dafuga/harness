// @harness-uid u_kw7hf3onif
import { statfsSync } from 'node:fs';
import { readdir, writeFile } from 'node:fs/promises';
import { hostname, tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import type { Page } from '@playwright/test';
import { captureLaunch } from './part-tester/captureText';
import type { RenderedItem } from './designCropCandidates.types';
import { savePlanLooks } from './designSavedLooks';
import type { CapturedLooks } from './designSavedLooks.types';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { EvidenceTreeAdapter } from '../../../adapters/verification-evidence/EvidenceTreeAdapter';
import { ExpectedCliError } from '../../../core/errors';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import { closeChromium } from '../../../services/planning-collaboration/design-canvas-service/closeChromium';
/**
 * Under Bun (seen on 1.2.18), the first garbage collection after a browser was launched and
 * closed in this process makes the runtime lose a child command started in between: its exit is
 * never reported. Real builds stopped at this point with "EBADF: bad file descriptor,
 * epoll_ctl". Collect at once, before any child can start; running children are not touched.
 */
const settleRuntime = () => (globalThis as { Bun?: { gc(force: boolean): void } }).Bun?.gc(true);
const browserCrash =
	/target crashed|target page, context or browser has been closed|browser has been closed|enospc|no space left on device/i;
const minTmpBytes = 64 * 1024 * 1024;
const minTmpInodes = 1024;
const minTmpInodeRatio = 0.01;

function isBrowserCrash(error: unknown): boolean {
	if (
		typeof error === 'object' &&
		error !== null &&
		(error as { code?: unknown }).code === 'ENOSPC'
	)
		return true;
	const text = error instanceof Error ? error.message : String(error);
	return browserCrash.test(text);
}

function tmpSpaceProblem(dir = tmpdir()): string | undefined {
	try {
		const { bavail, bsize, files, ffree } = statfsSync(dir);
		const totalInodes = Number(files);
		const freeInodes = Number(ffree);
		if (
			totalInodes > 0 &&
			(freeInodes < minTmpInodes || freeInodes / totalInodes < minTmpInodeRatio)
		)
			return `${dir} is out of inodes (${freeInodes} free of ${totalInodes})`;
		const freeBytes = Number(bavail) * Number(bsize);
		if (freeBytes < minTmpBytes) {
			const freeMb = Math.max(0, Math.floor(freeBytes / (1024 * 1024)));
			return `${dir} is full (${freeMb} MiB free)`;
		}
	} catch {
		return undefined;
	}
	return undefined;
}

function describeBrowserCrash(error: unknown): Error {
	const dir = tmpdir();
	const first = (error instanceof Error ? error.message : String(error)).split('\n')[0].trim();
	const hint = tmpSpaceProblem(dir) ?? `check host memory, load, or ${dir}`;
	return new Error(`Chromium crashed after retry (${hint}): ${first}`, { cause: error });
}

async function openPlanBoard<T>(
	root: string,
	html: string,
	run: (page: Page) => Promise<T>
): Promise<T> {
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
		await closeChromium(browser).catch(() => undefined);
		settleRuntime();
	}
}

export async function inspectPlanBoard<T>(
	root: string,
	html: string,
	run: (page: Page) => Promise<T>
): Promise<T> {
	try {
		return await openPlanBoard(root, html, run);
	} catch (firstError) {
		if (!isBrowserCrash(firstError)) throw firstError;
		try {
			return await openPlanBoard(root, html, run);
		} catch (retryError) {
			throw isBrowserCrash(retryError) ? describeBrowserCrash(retryError) : retryError;
		}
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
	return viewport;
}
/** Writes the exact rendered primary artboard HTML, viewport metadata, and element boxes for the part tester. */
export async function saveRenderedArtboard(
	run: string,
	source: { path: string; blob: string },
	primary: {
		html: string;
		viewport: { width: number; height: number };
		elements: RenderedItem[];
		looks?: CapturedLooks;
		picture: { file: string };
	}
) {
	const meta = {
		html: 'artboard-0.html',
		image: primary.picture.file,
		sourcePath: source.path,
		blob: source.blob,
		viewport: primary.viewport,
		elementIdScheme: 'body-document-order',
		// Fonts differ between computers: a check elsewhere allows text drawn a little wider.
		host: hostname()
	};
	await writeFile(join(run, 'artboard-0.html'), primary.html);
	await writeFile(join(run, 'artboard-render.json'), JSON.stringify(meta, null, 2) + '\n');
	await writeFile(join(run, 'elements.json'), JSON.stringify(primary.elements, null, 2) + '\n');
	if (primary.looks) {
		const { viewport, elements, looks } = primary;
		await savePlanLooks(run, { blob: source.blob, viewport, theme: 'light', elements }, looks);
	}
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

/** A remote this computer holds as files, so a push to it reaches nobody else. */
const onThisComputer = (url: string) => isAbsolute(url) || /^(file:\/\/|\.\.?\/)/.test(url);

/** Pushes `refs/harness/build-plans/<commit>` to origin so other hosts can fetch the reviewed plan. */
export async function pushPlanRef(root: string, commit: string) {
	const git = new GitAdapter(root);
	const url = await git.attempt(['remote', 'get-url', '--push', 'origin']);
	if (!url) return;
	const ref = 'refs/harness/build-plans/' + commit;
	if (process.env.HARNESS_BUILD_MOCK_RUNNER === '1' && !onThisComputer(url.trim())) {
		console.error(`MOCK: plan ref ${ref} is not pushed to origin.`);
		return;
	}
	if ((await git.exec(['cat-file', '-e', `${commit}^{commit}`])).code !== 0) return;
	const pushed = await git.exec(['push', '--no-verify', '--quiet', 'origin', `${commit}:${ref}`]);
	if (pushed.code !== 0)
		throw new ExpectedCliError(
			`Could not push ${ref} to origin: ${pushed.stderr.trim() || 'git push failed'}.`
		);
}

/** Publishes the generated plan directory onto refs/harness/build-plans/<commit> and pushes it to origin. */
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
	await pushPlanRef(root, commit);
}
