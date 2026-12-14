import { describe, expect, it } from 'vitest';
import {
	auditRenderedDomIssues,
	type RenderedDomSnapshot
} from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks';
import {
	catalogFixturePropShapeIssues,
	catalogPassedPropIssues
} from '../src/commands/development-tooling/factory-command/uiWiringCatalogPropShapes';
import type { z } from 'zod';
import type { wiring } from '../src/commands/development-tooling/factory-command/uiWiringPlan';

type WiringPlan = z.infer<typeof wiring>;

const GALLERY_COMP =
	'packages/reports/src/components/explorer-ui/explorer-gallery/ExplorerCaptureGallery.svelte';
const PAGE_COMP = 'src/pages/ProjectPageDetail.svelte';

function baseSnapshot(overrides: Partial<RenderedDomSnapshot> = {}): RenderedDomSnapshot {
	const box = { left: 24, top: 24, right: 224, bottom: 56, width: 200, height: 32 };
	return {
		isShell: false,
		viewport: { width: 1440, height: 900 },
		rootText: 'Example Page',
		rootRect: { left: 0, top: 0, right: 1200, bottom: 900, width: 1200, height: 900 },
		firstContentTop: 80,
		h1s: [{ text: 'Example Page', visible: true }],
		headings: [{ tag: 'h1', text: 'Example Page', visible: true }],
		cards: [],
		looseIconsOrButtons: 0,
		clippedTexts: [],
		countLabels: [],
		visibleItemCount: 1,
		sectionTexts: [],
		h1Rect: box,
		firstContentRect: { left: 24, top: 80, right: 1124, bottom: 500, width: 1100, height: 420 },
		titleToContentGap: 24,
		...overrides
	};
}

type JsonVal = string | number | boolean | null | JsonVal[] | { [key: string]: JsonVal };

function sampleDetailPlan(opts: {
	galleryItems: JsonVal[];
	pagePart: { [key: string]: JsonVal };
}): Pick<WiringPlan, 'bindings' | 'states'> & { target: string } {
	return {
		target: 'ProjectPageDetail',
		bindings: [
			{
				kind: 'field',
				selector: 'main',
				label: 'part',
				component: PAGE_COMP,
				prop: 'part',
				factory: 'ReadPartDetail',
				step: 'read-part-detail',
				port: 'part',
				module: 'ReadPartDetail.read-part-detail',
				moduleSha256: null,
				definitionSha256: null
			},
			{
				kind: 'field',
				selector: 'section.capture-gallery',
				label: 'ExplorerCaptureGallery',
				component: GALLERY_COMP,
				prop: 'items',
				factory: 'ReadPartDetail',
				step: 'read-part-detail',
				port: 'part',
				module: 'ReadPartDetail.read-part-detail',
				moduleSha256: null,
				definitionSha256: null
			}
		],
		states: [
			{
				name: 'populated',
				when: 'Part loaded',
				shows: 'Part detail',
				fixtureProps: {
					[PAGE_COMP]: { part: opts.pagePart },
					[GALLERY_COMP]: { items: opts.galleryItems }
				}
			}
		]
	};
}

describe('visible image hard check and catalog component prop shape preflight', () => {
	it('reports visible broken/unloaded/missing-src images with selector + src (ProjectPageDetail 034622 regression)', () => {
		const zeroWidth = auditRenderedDomIssues(
			baseSnapshot({
				brokenImages: [
					{
						selector: 'button.ex-gallery-shot > img',
						src: '/part-previews/sample-page-full.webp',
						alt: 'undefined at undefined',
						reason: 'naturalWidth=0'
					}
				]
			})
		);
		expect(
			zeroWidth.some(
				(i) =>
					i.includes('button.ex-gallery-shot > img') &&
					i.includes('src="/part-previews/sample-page-full.webp"') &&
					i.includes('naturalWidth=0')
			)
		).toBe(true);

		const missingSrc = auditRenderedDomIssues(
			baseSnapshot({
				brokenImages: [{ selector: 'img.preview', src: '', alt: '', reason: 'missing src' }]
			})
		);
		expect(
			missingSrc.some((i) => i.includes('img.preview') && i.includes('missing') && i.includes('src=""'))
		).toBe(true);

		const uncompiledHxImg = auditRenderedDomIssues(
			baseSnapshot({
				brokenImages: [
					{
						selector: 'button.ex-gallery-shot > hx-img',
						src: '/part-previews/sample-page-full.webp',
						alt: '',
						reason: 'uncompiled <hx-img> element (not a loaded <img>)'
					}
				]
			})
		);
		expect(
			uncompiledHxImg.some(
				(i) => i.includes('button.ex-gallery-shot > hx-img') && i.includes('uncompiled <hx-img>')
			)
		).toBe(true);

		const ok = auditRenderedDomIssues(baseSnapshot({ brokenImages: [] }));
		expect(ok.some((i) => /Broken or unloaded image/i.test(i))).toBe(false);
	});

	it('refuses page code passing previews.design into ExplorerCaptureGallery.items (ExplorerGalleryItem mismatch)', () => {
		const validGalleryItem = {
			id: 'populated|desktop',
			state: 'populated',
			stateTitle: 'Populated',
			device: 'desktop',
			missing: false,
			url: '/part-previews/sample-page-full.webp',
			build: 'v12',
			capturedAt: '2026-12-13T09:00:00.000Z',
			caption: 'Captured from build v12',
			note: 'Captured from build v12'
		};
		const rawPreviewItem = {
			sha256: 'e3b0c44298fc',
			url: '/part-previews/sample-page-full.webp',
			scenario: 'populated',
			state: 'populated',
			viewport: 'desktop',
			title: 'Populated desktop capture',
			width: 584,
			height: 428
		};
		const plan = sampleDetailPlan({
			galleryItems: [validGalleryItem],
			pagePart: {
				previews: { design: [rawPreviewItem], recorded: null },
				gallery: [validGalleryItem]
			}
		});

		const badIssues = catalogPassedPropIssues(process.cwd(), plan, [
			{
				path: PAGE_COMP,
				content: `<ExplorerCaptureGallery items={part?.previews?.design ?? []} />`
			}
		]);
		expect(badIssues.length).toBeGreaterThan(0);
		expect(badIssues[0]).toContain('ExplorerGalleryItem');
		expect(badIssues[0]).toContain('stateTitle');

		const goodIssues = catalogPassedPropIssues(process.cwd(), plan, [
			{
				path: PAGE_COMP,
				content: `<ExplorerCaptureGallery items={part?.gallery ?? []} />`
			}
		]);
		expect(goodIssues).toEqual([]);
	});

	it('refuses plan fixtures whose catalog component prop or page preview array lacks required ExplorerGalleryItem fields', () => {
		const rawPreviewItem = {
			url: '/part-previews/sample-page-full.webp',
			state: 'populated',
			viewport: 'desktop'
		};
		const badPlan = sampleDetailPlan({
			galleryItems: [rawPreviewItem],
			pagePart: { previews: { design: [rawPreviewItem], recorded: null } }
		});
		const issues = catalogFixturePropShapeIssues(process.cwd(), badPlan);
		expect(issues.some((i) => i.includes('ExplorerCaptureGallery.svelte.items') && i.includes('ExplorerGalleryItem'))).toBe(true);
		expect(issues.some((i) => i.includes('previews.design') && i.includes('ExplorerGalleryItem'))).toBe(true);
	});
});
