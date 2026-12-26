import { collectPageControls } from '../../development-tooling/factory-command/UIPlanFactory/prototypePageControls';
import type { Page } from '@playwright/test';
import { hubComponentScenes, openHubScene, HUB_PAGE_RECIPES } from './prototypeHubScenes';
import {
	applyHubState,
	captureLayout,
	captureElementCrop,
	captureViewportCrop,
	dispatchHubActions,
	waitForStableFrame
} from './prototypeDriver';
import type {
	CaptureCollector,
	CropViewport,
	FilterSets,
	HubComponentScene,
	HubPageRecipe,
	PrototypeCropOptions,
	ReferenceCropEntry
} from './prototypeReferenceCrops.types';
import type { PrototypeBundle } from './prototypeSchema';

export const VIEWPORT_DIMENSIONS = {
	phone: { width: 390, height: 844, deviceScaleFactor: 1 },
	tablet: { width: 834, height: 1194, deviceScaleFactor: 1 },
	desktop: { width: 1440, height: 900, deviceScaleFactor: 1 }
} as const;

const BUNDLE_STATES = ['default', 'empty', 'loading', 'unavailable'] as const;

function buildFilters(options: PrototypeCropOptions): FilterSets {
	return {
		statesAllow: options.statesFilter?.length ? new Set(options.statesFilter) : null,
		partsAllow: options.partsFilter?.length ? new Set(options.partsFilter) : null
	};
}

export async function captureBundleViewport(
	page: Page,
	bundle: PrototypeBundle,
	viewport: CropViewport,
	ctx: { options: PrototypeCropOptions; collector: CaptureCollector }
): Promise<void> {
	const states = ctx.options.statesFilter?.length ? ctx.options.statesFilter : [...BUNDLE_STATES];
	const partsAllow = ctx.options.partsFilter?.length ? new Set(ctx.options.partsFilter) : null;
	for (const p of bundle.design.pages) {
		const pagePart = p.id.charAt(0).toUpperCase() + p.id.slice(1) + 'Page';
		for (const state of states) {
			await setBundleState(page, p.id, state);
			await captureBundlePageAndParts(page, {
				pageId: p.id,
				pagePart,
				state,
				viewport,
				partsAllow,
				options: ctx.options,
				crops: ctx.collector.crops
			});
		}
	}
}

async function setBundleState(page: Page, id: string, state: string): Promise<void> {
	await page.evaluate(
		({ pageId, st }) => {
			const api = (
				globalThis as unknown as {
					__harnessPrototype?: {
						setPage(id: string): boolean;
						setState(st: string): string;
						closeDetail(): void;
					};
				}
			).__harnessPrototype;
			api?.closeDetail();
			api?.setPage(pageId);
			api?.setState(st);
		},
		{ pageId: id, st: state }
	);
	await waitForStableFrame(page);
}

async function captureBundlePageAndParts(
	page: Page,
	info: {
		pageId: string;
		pagePart: string;
		state: string;
		viewport: CropViewport;
		partsAllow: Set<string> | null;
		options: PrototypeCropOptions;
		crops: Record<string, ReferenceCropEntry>;
	}
): Promise<void> {
	const { pageId, pagePart, state, viewport, partsAllow, options, crops } = info;
	if (!partsAllow || partsAllow.has(pagePart)) {
		const entry = await captureViewportCrop(
			page,
			options.outDir,
			{ part: pagePart, page: pageId, state, viewport },
			VIEWPORT_DIMENSIONS[viewport]
		);
		crops[entry.id] = entry;
	}
	const visibleParts = await page.evaluate(() => {
		const api = (globalThis as unknown as { __harnessPrototype?: { listParts(): string[] } })
			.__harnessPrototype;
		return api ? api.listParts() : [];
	});
	for (const part of visibleParts) {
		if (part === pagePart || (partsAllow && !partsAllow.has(part))) continue;
		const key = `component-${part}-${state}-${viewport}`;
		if (crops[key]) continue;
		const entry = await captureElementCrop(page, options.outDir, {
			part,
			page: pageId,
			state,
			viewport
		});
		if (entry) crops[entry.id] = entry;
	}
}

async function captureHubPageRecipe(
	page: Page,
	recipe: HubPageRecipe,
	ctx: {
		viewport: CropViewport;
		outDir: string;
		filters: FilterSets;
		collector: CaptureCollector;
	}
): Promise<void> {
	for (const state of recipe.states) {
		if (ctx.filters.statesAllow && !ctx.filters.statesAllow.has(state)) continue;
		await dispatchHubActions(page, recipe.setup);
		await applyHubState(page, state);
		await waitForStableFrame(page);
		if (recipe.route !== 'about') {
			// About is shown signed out, without the Hub frame.
			const layout = await captureLayout(page, ctx.outDir, recipe.route, state, ctx.viewport);
			ctx.collector.crops[layout.id] = layout;
		}
		if (ctx.filters.partsAllow && !ctx.filters.partsAllow.has(recipe.pageName)) continue;
		const entry = await captureViewportCrop(
			page,
			ctx.outDir,
			{ part: recipe.pageName, page: recipe.route, state, viewport: ctx.viewport },
			VIEWPORT_DIMENSIONS[ctx.viewport]
		);
		ctx.collector.crops[entry.id] = entry;
		await collectPageControls(page, recipe.pageName, ctx.collector);
	}
}

async function captureHubScene(
	page: Page,
	scene: HubComponentScene,
	ctx: {
		viewport: CropViewport;
		outDir: string;
		filters: FilterSets;
		collector: CaptureCollector;
	}
): Promise<void> {
	const state = scene.state ?? 'default';
	if (ctx.filters.statesAllow && !ctx.filters.statesAllow.has(state)) return;
	const wanted = scene.parts.filter(
		(part) =>
			(!ctx.filters.partsAllow || ctx.filters.partsAllow.has(part)) &&
			!ctx.collector.crops[`component-${part}-${state}-${ctx.viewport}`]
	);
	if (!wanted.length) return;
	await openHubScene(page, scene, dispatchHubActions);
	await waitForStableFrame(page);
	for (const part of wanted) {
		const entry = await captureElementCrop(page, ctx.outDir, {
			part,
			page: scene.page,
			state,
			viewport: ctx.viewport
		});
		if (entry) ctx.collector.crops[entry.id] = entry;
		else {
			ctx.collector.missing.push({
				id: `component-${part}-${state}-${ctx.viewport}`,
				kind: 'component',
				part,
				state,
				viewport: ctx.viewport,
				reason: `Not visible in scene ${scene.id}`
			});
		}
	}
}

export async function captureHubViewport(
	page: Page,
	viewport: CropViewport,
	context: { options: PrototypeCropOptions; collector: CaptureCollector },
	html: string
): Promise<void> {
	const { options, collector } = context;
	const filters = buildFilters(options);
	const ctx = { viewport, outDir: options.outDir, filters, collector };
	for (const recipe of HUB_PAGE_RECIPES) {
		if (
			filters.partsAllow &&
			!filters.partsAllow.has('AppShell') &&
			!filters.partsAllow.has(recipe.pageName)
		)
			continue;
		await captureHubPageRecipe(page, recipe, ctx);
	}
	for (const scene of hubComponentScenes(html)) {
		await captureHubScene(page, scene, ctx);
	}
}
