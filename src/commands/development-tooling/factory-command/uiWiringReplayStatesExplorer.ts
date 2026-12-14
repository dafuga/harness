// @harness-uid u_kw7hf3onif
import { buildExplorerGallery } from '../../../../packages/reports/src/components/explorer-ui/explorer-gallery/explorerCaptureGallery';
import type { StateLike, StateRes } from './uiWiringReplayNormalize.types';
import { V12_SAMPLE_FACTORIES } from './uiWiringReplaySamples';

const PH_KEY = 'packages/reports/src/built/components/PageHeading.svelte';
const GAL_KEY = 'packages/reports/src/components/explorer-ui/explorer-gallery/ExplorerCaptureGallery.svelte';

function normalizeFactoryDetailState(st: StateLike, pageComp: string): StateRes {
	const curPart = st.fixtureProps?.[pageComp]?.part as Record<string, unknown> | null | undefined;
	if (!curPart || typeof curPart !== 'object') return { state: st, changed: false };
	const updatedPart = {
		...curPart,
		id: 'BuildFactory', name: 'BuildFactory', title: 'Build factory',
		summary: 'Builds verified modules from an approved plan.',
		plainSummary: 'Builds verified modules from an approved plan.',
		group: 'build-pipeline', status: 'built',
		stepNames: ['verify-plan', 'code-part', 'test-states'],
		steps: [
			{ id: 'verify-plan', name: 'Verify plan', status: 'passed', inputs: ['projectId', 'approvedPlan', 'designSpec'], outputs: ['verifiedWiring', 'slotMap'], apiRequest: 'GET /api/projects/:projectId/parts/:partId', placement: 'Build preflight' },
			{ id: 'code-part', name: 'Code part', status: 'passed', inputs: ['verifiedWiring', 'slotMap'], outputs: ['builtComponent', 'verificationReceipt'], apiRequest: null, placement: 'packages/reports/src/built' },
			{ id: 'test-states', name: 'Test states', status: 'passed', inputs: ['builtComponent'], outputs: [], apiRequest: null, placement: null }
		],
		latestRun: { status: 'passed', ranAt: '2026-12-13T18:42:00.000Z' },
		preview: { scenario: 'plan-sheet', state: 'plan-sheet', viewport: 'sheet', thumbUrl: '/part-previews/sample-factory-thumb.webp', fullUrl: '/part-previews/sample-factory-full.webp' }
	};
	return {
		changed: true,
		state: {
			...st,
			shows: 'Capitalized "Built" pill once (green), own preview omitted when null, no empty cells ("Not recorded"), "Passed" once + timeLabel, neutral Steps/Mock copy, left edge x=52',
			fixtureProps: {
				...st.fixtureProps,
				[pageComp]: { ...st.fixtureProps![pageComp], part: updatedPart },
				...(st.fixtureProps?.[PH_KEY] ? { [PH_KEY]: { ...st.fixtureProps[PH_KEY], title: 'Build factory' } } : {})
			}
		}
	};
}

function normalizeProjectPartsState(st: StateLike, pageComp: string): StateRes {
	const ov = st.fixtureProps?.[pageComp]?.overview as { changedParts?: Array<Record<string, unknown>> } | undefined;
	if (!ov || !Array.isArray(ov.changedParts) || !ov.changedParts.length) return { state: st, changed: false };
	const total = ov.changedParts.length;
	const nextParts = ov.changedParts.map((row, idx) => {
		if (total > 1 && idx === total - 1) return { ...row, preview: null };
		const kind = String(row.kind ?? '').toLowerCase();
		const prefix = kind.includes('factor') ? 'sample-factory' : kind.includes('component') ? 'sample-card' : 'sample-page';
		return {
			...row,
			preview: { scenario: 'populated', state: 'populated', viewport: 'desktop', thumbUrl: `/part-previews/${prefix}-thumb.webp`, fullUrl: `/part-previews/${prefix}-full.webp` }
		};
	});
	return {
		changed: true,
		state: { ...st, fixtureProps: { ...st.fixtureProps, [pageComp]: { ...st.fixtureProps![pageComp], overview: { ...ov, changedParts: nextParts } } } }
	};
}

function normalizeDetailGalleryState(st: StateLike, target: string, pageComp: string): StateRes {
	const isComp = /Component/i.test(target);
	const imgUrl = isComp ? '/part-previews/sample-card-full.webp' : '/part-previews/sample-page-full.webp';
	const declaredStates = isComp
		? [{ scenarioId: 'sc-1', id: 'populated', title: 'Populated', coverage: 'verified' }, { scenarioId: 'sc-1', id: 'empty', title: 'Empty', coverage: 'declared' }]
		: [
				{ scenarioId: 'sc-1', id: 'populated', title: 'Populated', coverage: 'verified' },
				{ scenarioId: 'sc-1', id: 'empty', title: 'Empty', coverage: 'declared' },
				{ scenarioId: 'sc-1', id: 'loading', title: 'Loading', coverage: 'declared' },
				{ scenarioId: 'sc-1', id: 'error', title: 'Error', coverage: 'declared' }
			];
	const galleryItems = buildExplorerGallery({
		states: declaredStates.slice(0, 2).map((s) => ({ id: s.id, title: s.title })),
		captures: [
			{ state: 'populated', viewport: 'desktop', url: imgUrl, build: 'v12', capturedAt: 'Dec 13, 09:00' },
			{ state: 'populated', viewport: 'tablet', url: imgUrl, build: 'v12', capturedAt: 'Dec 13, 09:00' },
			{ state: 'populated', viewport: 'phone', url: imgUrl, build: 'v12', capturedAt: 'Dec 13, 09:00' }
		]
	}).map((item) => (item.missing ? item : { ...item, rawCapturedAt: '2026-12-13T09:00:00.000Z' }));
	const curPart = (st.fixtureProps![pageComp].part ?? {}) as Record<string, unknown>;
	const nextPart: Record<string, unknown> = {
		...curPart,
		states: declaredStates,
		gallery: galleryItems,
		...(isComp
			? {
					outputs: [
						{ name: 'card', type: 'element', description: 'Rendered card container with header, body, and optional footer.' },
						{ name: 'link', type: null, description: null },
						{ name: 'statusBadge', type: 'element', description: 'Status indicator pill reflecting the current lifecycle state.' },
						{ name: 'actionSlot', type: 'snippet', description: 'Optional trailing action button or route link.' }
					]
				}
			: { composition: { level: 'page', uses: ['PageHeading', 'ExplorerCaptureGallery', 'HubPageStateFrame'] } })
	};
	const note = isComp
		? 'Single Screenshots heading (ExplorerCaptureGallery); missing output type/description shows "Not described"; long output lists wrap cleanly; compact no-captures notice with no large gap'
		: 'Single Screenshots heading (ExplorerCaptureGallery: object-position:top, full width visible, one-line caption, capitalized Desktop/Tablet/Phone); real part.composition.level; Declared states once';
	return {
		changed: true,
		state: {
			...st,
			...(st.name === 'populated' ? { shows: note } : {}),
			fixtureProps: {
				...st.fixtureProps,
				[pageComp]: { ...st.fixtureProps![pageComp], part: nextPart },
				...(st.fixtureProps?.[GAL_KEY] ? { [GAL_KEY]: { items: galleryItems } } : {})
			}
		}
	};
}

function normalizeExplorerEmpty(st: StateLike, pageComp?: string): StateRes {
	const wanted = 'PageHeading title "Part not found" with at least 24px gap to the notice box below, breadcrumb and tabs intact, and no sample card';
	const nextFp = { ...(st.fixtureProps ?? {}) };
	let fpChanged = false;
	if (nextFp[PH_KEY]?.title !== 'Part not found') { nextFp[PH_KEY] = { ...(nextFp[PH_KEY] ?? {}), title: 'Part not found' }; fpChanged = true; }
	if (pageComp && nextFp[pageComp] && nextFp[pageComp].part !== null) { nextFp[pageComp] = { ...nextFp[pageComp], part: null }; fpChanged = true; }
	return st.shows !== wanted || fpChanged ? { changed: true, state: { ...st, shows: wanted, fixtureProps: nextFp } } : { changed: false, state: st };
}

function normalizeTaskDetailEmpty(st: StateLike, pageComp?: string): StateRes {
	const wanted = 'PageHeading title "Task not found" (once), notice box containing only "It may have been removed or the link is wrong." and a link back to /tasks, with no blank data card';
	const nextFp = { ...(st.fixtureProps ?? {}) };
	let fpChanged = false;
	if (pageComp && nextFp[pageComp] && nextFp[pageComp].title !== null) { nextFp[pageComp] = { ...nextFp[pageComp], title: null }; fpChanged = true; }
	return st.shows !== wanted || fpChanged ? { changed: true, state: { ...st, shows: wanted, ...(fpChanged ? { fixtureProps: nextFp } : {}) } } : { changed: false, state: st };
}

function normalizeTaskDetailPopulated(st: StateLike, pageComp?: string): StateRes {
	const wanted = 'Heading aligned with full-width card (pill under title at 390px), project eyebrow above h1, no 42px glyph, avatar with 2-letter initials beside agent name, Started time, Current work, "Latest note" label, Tasks link, and Open chat button';
	const nextFp = { ...(st.fixtureProps ?? {}) };
	let fpChanged = false;
	const phTitle = nextFp[PH_KEY]?.title;
	if (pageComp && nextFp[pageComp] && typeof phTitle === 'string' && phTitle.trim() && nextFp[pageComp].title !== phTitle) {
		nextFp[pageComp] = { ...nextFp[pageComp], title: phTitle };
		fpChanged = true;
	}
	return st.shows !== wanted || fpChanged ? { changed: true, state: { ...st, shows: wanted, ...(fpChanged ? { fixtureProps: nextFp } : {}) } } : { changed: false, state: st };
}

function normalizeDetailEmptyOrTitle(st: StateLike, isExplorerPartDetail: boolean, isTaskDetail: boolean, pageComp?: string): StateRes {
	if (st.notApplicable) return { changed: false, state: st };
	if (isExplorerPartDetail && st.name === 'empty') return normalizeExplorerEmpty(st, pageComp);
	if (isTaskDetail && st.name === 'empty') return normalizeTaskDetailEmpty(st, pageComp);
	if (isTaskDetail && st.name === 'populated') return normalizeTaskDetailPopulated(st, pageComp);
	return { changed: false, state: st };
}

export function normalizeExplorerAndDetailState(
	st: StateLike,
	target: string,
	pageComp: string | undefined,
	isExplorerPartDetail: boolean,
	isTaskDetail: boolean,
	hasPageHeadingTitle: boolean
): StateRes {
	let next = st;
	let changed = false;
	if (target === 'ProjectFactories' && !st.notApplicable && pageComp && next.fixtureProps?.[pageComp]) {
		const curPage = { ...next.fixtureProps[pageComp] };
		delete curPage.parts2;
		if (st.name === 'populated') {
			curPage.factories = V12_SAMPLE_FACTORIES;
			changed = true;
			next = { ...next, shows: 'Two groups "Hub operations" and "Build pipeline" with count each; square tiles with title, plainSummary, optional preview.thumbUrl or quiet step names (never "No screenshot yet") linking to detail', fixtureProps: { ...next.fixtureProps, [pageComp]: curPage } };
		} else if (st.name === 'empty') {
			curPage.factories = [];
			changed = true;
			next = { ...next, fixtureProps: { ...next.fixtureProps, [pageComp]: curPage } };
		}
	} else if (target === 'ProjectFactoryDetail' && st.name === 'populated' && !st.notApplicable && pageComp && next.fixtureProps?.[pageComp]) {
		const r = normalizeFactoryDetailState(next, pageComp);
		next = r.state; changed = changed || r.changed;
	}
	if (target === 'ProjectPages' && st.name === 'empty' && !st.notApplicable) {
		const wanted = 'Left-aligned PageHeading, breadcrumb, tabs, and empty-state notice ("No pages yet") aligned to the same content container left/right edges (never off-centre)';
		if (next.shows !== wanted) { changed = true; next = { ...next, shows: wanted }; }
	}
	if (target === 'ProjectParts' && st.name === 'populated' && !st.notApplicable && pageComp && next.fixtureProps?.[pageComp]) {
		const r = normalizeProjectPartsState(next, pageComp);
		next = r.state; changed = changed || r.changed;
	}
	if (/^Project(?:Page|Component)Detail$/i.test(target) && st.name !== 'empty' && !st.notApplicable && pageComp && next.fixtureProps?.[pageComp]) {
		const r = normalizeDetailGalleryState(next, target, pageComp);
		next = r.state; changed = changed || r.changed;
	}
	const det = normalizeDetailEmptyOrTitle(next, isExplorerPartDetail, isTaskDetail, pageComp);
	next = det.state; changed = changed || det.changed;
	if (hasPageHeadingTitle && next.fixtureProps && pageComp && next.fixtureProps[pageComp] && 'taskTitle' in next.fixtureProps[pageComp]) {
		changed = true;
		const nextPageProps = { ...next.fixtureProps[pageComp] };
		delete nextPageProps.taskTitle;
		next = { ...next, fixtureProps: { ...next.fixtureProps, [pageComp]: nextPageProps } };
	}
	return { state: next, changed };
}
