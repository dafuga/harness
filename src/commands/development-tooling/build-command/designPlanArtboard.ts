// @harness-uid u_kw7hf3onif
import { basename, dirname } from 'node:path';
import type { Page } from '@playwright/test';
import type { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import { ExpectedCliError } from '../../../core/errors';
import { z } from 'zod';

const canvas = z.object({ artboards: z.array(z.object({ file: z.string(), title: z.string() })) });
const key = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

export async function findPlanArtboard(tree: CommitTreeAdapter, name: string) {
	const target = name.replace(/^(?:Hub|App)(?=[A-Z])/, '').replace(/(?:Page|Screen)$/, '');
	const files = await tree.list();
	const metas = files.filter((f) => /^designs\/[^/]+\/canvas\.json$/.test(f.path));
	const ranked = (
		await Promise.all(
			metas.map(async (m) =>
				canvas.parse(JSON.parse(await tree.read(m.path))).artboards.map((a) => {
					const file = basename(a.file, '.html'),
						stem = file.replace(/(?:Desktop|Web)$/, '');
					let score = 0;
					if (key(stem) === key(target)) score = 6;
					else if (key(stem) === key(target.replace(/(?:Detail|Index|Overview)$/, ''))) score = 5;
					else if (key(a.title.split(':')[0]) === key(target)) score = 2;
					return {
						path: dirname(m.path) + '/' + a.file,
						score: score && score + Number(/Desktop$/.test(file)),
						title: a.title
					};
				})
			)
		)
	)
		.flat()
		.filter((a) => a.score > 0)
		.sort((a, b) => b.score - a.score);
	if (!ranked[0]) return undefined;
	if (ranked[0].score === ranked[1]?.score)
		throw new ExpectedCliError(
			'Ambiguous design for ' +
				name +
				': ' +
				ranked
					.filter((a) => a.score === ranked[0].score)
					.map((a) => a.path)
					.join(', ')
		);
	const match = ranked[0],
		entry = files.find((f) => f.path === match.path);
	if (!entry) throw new ExpectedCliError('Canvas entry has no committed artboard: ' + match.path);
	return { ...match, blob: entry.hash, html: await tree.read(match.path) };
}

export async function inspectPlanBoard<T>(
	root: string,
	html: string,
	run: (page: Page, nodes: Awaited<ReturnType<typeof visibleNodes>>) => Promise<T>
) {
	const browser = await (await loadChromium(root)).launch();
	try {
		const context = await browser.newContext({
			viewport: { width: 1440, height: 900 },
			javaScriptEnabled: false,
			serviceWorkers: 'block'
		});
		await context.route('**/*', (route) => route.abort());
		const page = await context.newPage();
		await page.setContent(html, { waitUntil: 'load' });
		return await run(page, await visibleNodes(page));
	} finally {
		await browser.close();
	}
}

async function visibleNodes(page: Page) {
	return page.evaluate(() => {
		const main = globalThis.document.querySelector('main') ?? globalThis.document.body;
		const nodes = [main, ...main.querySelectorAll('*')].filter((el) => {
			const r = el.getBoundingClientRect();
			return (
				!el.closest('svg,style,script') &&
				r.width > 1 &&
				r.height > 1 &&
				r.y < globalThis.innerHeight &&
				r.bottom > 0 &&
				r.right > 0 &&
				r.left < globalThis.innerWidth &&
				globalThis.getComputedStyle(el).visibility !== 'hidden'
			);
		});
		return nodes.map((el, i) => {
			const tag = el.tagName.toLowerCase(),
				r = el.getBoundingClientRect();
			const label = (el.getAttribute('aria-label') ?? el.textContent ?? '')
				.trim()
				.replace(/\s+/g, ' ')
				.slice(0, 92);
			const path = [];
			for (let anc: Element | null = el; anc; anc = anc.parentElement) {
				const siblings = anc.parentElement
					? [...anc.parentElement.children].filter((s) => s.tagName === anc.tagName)
					: [];
				const pos = siblings.length > 1 ? ':nth-of-type(' + (siblings.indexOf(anc) + 1) + ')' : '';
				path.unshift(anc.tagName.toLowerCase() + pos);
			}
			return {
				i,
				selector: path.join(' > '),
				parent: nodes.indexOf(el.parentElement!),
				tag,
				classes: el.getAttribute('class') ?? '',
				label,
				x: Math.round(r.x),
				y: Math.round(r.y),
				width: Math.round(r.width),
				height: Math.round(r.height)
			};
		});
	});
}

export type PlanNode = Awaited<ReturnType<typeof visibleNodes>>[number];
