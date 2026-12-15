// @harness-uid u_kw7hf3onif
import type { Browser } from '@playwright/test';
import { z } from 'zod';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import { pickArtboardForViewport, resolveDesignArtboards } from './uiWiringArtboards';
import {
	appendCroppedComponents,
	appendDedicatedComponents,
	viewportForBoard
} from './uiWiringCaptureComponents';
import {
	buildCalloutLists,
	captureStateThumbnails,
	measureBindings,
	openArtboard
} from './uiWiringMeasure';
import { measureTextObstacles } from './uiWiringPlacement';
import { componentMappings, type wiring } from './uiWiringPlan';
import { pngDimensions, toDataUri, VIEWPORT_ORDER } from './uiWiringViews';
import type {
	AnnotatedView,
	CaptureOutput,
	DesignArtboardSource,
	ViewViewport
} from './uiWiringViews.types';

function buildViewEntry(
	meta: Pick<AnnotatedView, 'id' | 'scope' | 'title' | 'component' | 'viewport'>,
	dims: { width: number; height: number },
	imageDataUri: string,
	extras: Pick<AnnotatedView, 'callouts' | 'unmatched' | 'obstacles'>
): AnnotatedView {
	return {
		...meta,
		...dims,
		imageDataUri,
		callouts: extras.callouts,
		...(extras.unmatched?.length ? { unmatched: extras.unmatched } : {}),
		...(extras.obstacles?.length ? { obstacles: extras.obstacles } : {})
	};
}

async function capturePageAndComponents(
	browser: Browser,
	plan: z.infer<typeof wiring>,
	pageBoards: DesignArtboardSource[],
	compBoards: DesignArtboardSource[]
) {
	let states = plan.states;
	const views: AnnotatedView[] = [];
	const comps = (plan.components ?? componentMappings(plan)).map((c) => c.component);
	const isComp = plan.kind === 'component';
	for (const viewport of VIEWPORT_ORDER) {
		const board = pickArtboardForViewport(pageBoards, viewport);
		if (!board) continue;
		const { page, close } = await openArtboard(
			browser,
			board.html,
			viewportForBoard(board, viewport)
		);
		try {
			if (sampleTarget(viewport, plan.target))
				states = populatedStates(plan, await page.evaluate(artboardSamples, plan.target));
			const measured = await measureBindings(page, plan.bindings);
			const obstacles = await measureTextObstacles(page);
			const fullBuf = await page.screenshot({ type: 'png', fullPage: true });
			const dims = pngDimensions(fullBuf);
			const lists = buildCalloutLists(plan.bindings, measured);
			const meta: Parameters<typeof buildViewEntry>[0] = {
				id: `${isComp ? 'component' : 'page'}-${viewport}`,
				scope: isComp ? 'component' : 'page',
				title: plan.target,
				...(isComp && comps[0] ? { component: comps[0] } : {}),
				viewport
			};
			views.push(buildViewEntry(meta, dims, toDataUri(fullBuf), { ...lists, obstacles }));
			if (!isComp) {
				await appendCroppedComponents(
					{ page, bindings: plan.bindings, measured, dims, viewport, compBoards, obstacles },
					comps,
					views
				);
			}
		} finally {
			await close();
		}
	}
	await appendDedicatedComponents(browser, plan.bindings, compBoards, views);
	return { views, states };
}

export async function captureAnnotatedViews(
	root: string,
	input: Record<string, unknown>,
	plan: z.infer<typeof wiring>
): Promise<CaptureOutput & { states?: z.infer<typeof wiring>['states'] }> {
	const boards = resolveDesignArtboards(root, input, plan.target);
	if (!boards.length) return { views: [], stateThumbnails: [] };
	const stateBoards = boards.filter((b) => Boolean(b.state));
	const compBoards = boards.filter((b) => !b.state && Boolean(b.component));
	const pageBoards = boards.filter((b) => !b.state && !b.component);
	const chromium = await loadChromium(root);
	const browser = await chromium
		.launch({ timeout: 30_000 })
		.catch(() => chromium.launch({ timeout: 30_000 }));
	try {
		const capture = await capturePageAndComponents(browser, plan, pageBoards, compBoards);
		const stateThumbnails = await captureStateThumbnails(browser, stateBoards);
		return { ...capture, stateThumbnails };
	} finally {
		await browser.close();
	}
}

function sampleTarget(viewport: ViewViewport, target: string) {
	return (
		viewport === 'desktop' && ['ProjectDetail', 'ProjectFactories', 'HubQuotaRing'].includes(target)
	);
}

// Runs inside the offline artboard. Read only the visible example fields, never the full page.
function artboardSamples(target: string) {
	const text = (node: ParentNode, selector: string) =>
		node.querySelector(selector)?.textContent?.trim() ?? '';
	const all = (selector: string) =>
		Array.from(globalThis.document.querySelectorAll(selector)).slice(0, 50);
	const doc = globalThis.document;
	const heading = text(doc, 'h1');
	if (target === 'HubQuotaRing') {
		const rows = all('.rows li').map((row) => {
			const label = text(row, '.nm');
			const left = parseInt(text(row, '.pct'), 10);
			return { label, weekly: /\bweek$/i.test(label), left, reset: text(row, '.rs') };
		});
		const percent = parseInt(text(doc, '.big'), 10);
		if (!rows.length || !Number.isFinite(percent)) return {};
		const count = rows.filter((r) => r.weekly).length;
		const credits = text(doc, '.paid b');
		return { view: { rows, percent, count, credits } };
	}
	if (target === 'ProjectFactories') {
		const factories = all('a.card').map((card, index) => {
			const title = text(card, 'h3');
			const summary = text(card, 'p');
			const group = card.closest('section')?.getAttribute('aria-labelledby') ?? '';
			const projectName = text(doc, '.crumb li:nth-child(2) a');
			const row = { id: String(index + 1), name: title, title, summary, group };
			return { ...row, plainSummary: summary, projectName };
		});
		if (factories.length) return { projectId: 'example', factories, title: heading };
	}
	if (target !== 'ProjectDetail' || !heading) return {};
	const pages = all('a.tile').map((tile) => {
		const name = text(tile, '.name');
		return { id: tile.getAttribute('href')?.slice(1) ?? name, name, title: name };
	});
	const counts = Object.fromEntries(
		['pages', 'components', 'factories'].map((key) => [
			key,
			Number(text(doc, 'a.stat[href="#' + key + '"] strong'))
		])
	);
	const [, sourceRepository, collaborationCommit] = text(doc, 'details').match(
		/([\w.-]+\/[\w.-]+)\s*·\s*([a-f0-9]{7,40})$/i
	) ?? ['', '', ''];
	const project = { id: 'example', name: heading, sourceRepository, collaborationCommit };
	return { projectId: project.id, project, pages, counts };
}

function exampleFor(name: string, sample: Record<string, unknown>) {
	if (name === 'empty' && sample.view)
		return { ...sample, view: { rows: [], percent: null, count: 0, credits: null } };
	if (name === 'missing-data' && sample.view)
		return {
			...sample,
			view: { ...z.record(z.string(), z.json()).parse(sample.view), credits: null }
		};
	if (name === 'empty') return { ...sample, pages: [], factories: [] };
	if (name === 'missing') return { ...sample, project: null, counts: null, pages: [] };
	if (name === 'unlinked') {
		const project = {
			...z.record(z.string(), z.json()).parse(sample.project),
			sourceRepository: '',
			collaborationCommit: ''
		};
		return { ...sample, project, counts: null, pages: [] };
	}
	return sample;
}

function examples(plan: z.infer<typeof wiring>, samples: Record<string, unknown>) {
	const fixtureProps: Record<string, Record<string, z.infer<ReturnType<typeof z.json>>>> = {};
	for (const { kind, component, prop } of plan.bindings) {
		const fields = (fixtureProps[component] ??= {});
		if (kind !== 'field' || !Object.hasOwn(samples, prop)) continue;
		const result = z.json().safeParse(samples[prop]);
		if (result.success) fields[prop] = result.data;
	}
	return fixtureProps;
}

function interaction(name: string) {
	if (name === 'open' || name === 'repository-details-collapsed')
		return { sameViewAs: 'populated' };
	if (name === 'closed') return { reach: { clicks: [{ selector: 'button.close' }] } };
	if (name === 'repository-details-expanded')
		return { reach: { clicks: [{ selector: 'summary' }] } };
	return {};
}

export function populatedStates(plan: z.infer<typeof wiring>, samples: Record<string, unknown>) {
	if (!Object.keys(samples).length) return plan.states;
	const status = plan.bindings.some((b) =>
		/^(?:status|loading|error|offline|state)$/i.test(b.prop)
	);
	return plan.states.map((state) => {
		if (!('when' in state) || state.fixtureProps) return state;
		const name = state.name.toLowerCase().replace(/[ _]+/g, '-');
		if (!status && ['loading', 'error', 'offline', 'invalid-route-parameters'].includes(name))
			return {
				name: state.name,
				notApplicable: 'Route validation, read status and retry belong to the preview route.'
			};
		const fixtureProps = examples(plan, exampleFor(name, samples));
		return { ...state, fixtureProps, ...interaction(name) };
	});
}
