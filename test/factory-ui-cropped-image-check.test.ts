import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	auditCroppedImagesIssues,
	computeCroppedImageMetrics
} from '../src/commands/development-tooling/factory-command/factoryRunUiEyeCroppedImg';
import type { RenderedDomSnapshot } from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks.types';
import { auditRenderedDomIssues } from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks';

const ROOT = process.cwd();

function baseSnap(croppedImages: RenderedDomSnapshot['croppedImages']): RenderedDomSnapshot {
	return {
		isShell: false,
		viewport: { width: 390, height: 844 },
		rootText: 'Factories',
		rootRect: { top: 0, left: 0, right: 390, bottom: 600, width: 390, height: 600 },
		firstContentTop: 0,
		h1s: [{ text: 'Factories', visible: true }],
		headings: [{ tag: 'h1', text: 'Factories', visible: true }],
		cards: [],
		looseIconsOrButtons: 0,
		clippedTexts: [],
		countLabels: [],
		visibleItemCount: 1,
		sectionTexts: [],
		croppedImages
	};
}

describe('Cropped-image hard eye check (> 3% hidden via object-fit: cover or ancestor overflow: hidden)', () => {
	it('fails ProjectFactories 082000 480x360 image with object-fit: cover in 308x110 flat box (52% hidden) and passes 083100 contain/4:3', () => {
		const cropped = computeCroppedImageMetrics({
			selector: 'div.tile-preview > img',
			src: '/part-previews/factory-thumb.webp',
			objectFit: 'cover',
			borderRadius: '8px',
			hintText: 'tile-preview Factory diagram',
			naturalWidth: 480,
			naturalHeight: 360,
			boxWidth: 308,
			boxHeight: 110,
			visibleWidth: 308,
			visibleHeight: 110,
			clippedByAncestor: false
		});
		expect(cropped).toBeDefined();
		expect(cropped!.hiddenPct).toBe(52);
		const issues = auditRenderedDomIssues(baseSnap([cropped!]), { expectedSections: [] });
		expect(issues.some((i) => i.includes('image is cropped (52 % hidden)'))).toBe(true);
		expect(issues.some((i) => i.includes("aspect-ratio") && i.includes('object-fit: contain'))).toBe(true);

		// Fixed resume-083100 (4:3 with object-fit: contain) -> green
		const okContain = computeCroppedImageMetrics({
			selector: 'div.tile-preview > img',
			src: '/part-previews/factory-thumb.webp',
			objectFit: 'contain',
			borderRadius: '8px',
			hintText: 'tile-preview Factory diagram',
			naturalWidth: 480,
			naturalHeight: 360,
			boxWidth: 308,
			boxHeight: 231,
			visibleWidth: 308,
			visibleHeight: 231,
			clippedByAncestor: false
		});
		expect(okContain).toBeUndefined();
		expect(auditCroppedImagesIssues(baseSnap([]), '390x844')).toEqual([]);
	});

	it('fails images clipped > 3% by an ancestor with overflow: hidden, and exempts ONLY round avatars/icons up to 64px', () => {
		const ancestorClipped = computeCroppedImageMetrics({
			selector: 'div.preview-well > img',
			src: '/part-previews/flow.webp',
			objectFit: 'contain',
			borderRadius: '8px',
			hintText: 'preview-well',
			naturalWidth: 480,
			naturalHeight: 360,
			boxWidth: 300,
			boxHeight: 225,
			visibleWidth: 300,
			visibleHeight: 150,
			clippedByAncestor: true
		});
		expect(ancestorClipped).toBeDefined();
		expect(ancestorClipped!.hiddenPct).toBe(33);
		expect(ancestorClipped!.reason).toContain('ancestor overflow: hidden');

		// Exempt: round avatar <= 64px
		expect(
			computeCroppedImageMetrics({
				selector: 'div.avatar > img',
				src: '/avatar.png',
				objectFit: 'cover',
				borderRadius: '50%',
				hintText: 'avatar',
				naturalWidth: 200,
				naturalHeight: 100,
				boxWidth: 48,
				boxHeight: 48,
				visibleWidth: 48,
				visibleHeight: 48,
				clippedByAncestor: false
			})
		).toBeUndefined();

		// NOT exempt: round image > 64px (e.g. 96x96)
		expect(
			computeCroppedImageMetrics({
				selector: 'div.hero > img',
				src: '/hero.png',
				objectFit: 'cover',
				borderRadius: '50%',
				hintText: 'hero',
				naturalWidth: 200,
				naturalHeight: 100,
				boxWidth: 96,
				boxHeight: 96,
				visibleWidth: 96,
				visibleHeight: 96,
				clippedByAncestor: false
			})
		).toBeDefined();

		// Within <= 3% tolerance -> green
		expect(
			computeCroppedImageMetrics({
				selector: 'div.tile-preview > img',
				src: '/part-previews/flow.webp',
				objectFit: 'cover',
				borderRadius: '8px',
				hintText: 'tile-preview',
				naturalWidth: 480,
				naturalHeight: 360,
				boxWidth: 400,
				boxHeight: 295,
				visibleWidth: 400,
				visibleHeight: 295,
				clippedByAncestor: false
			})
		).toBeUndefined();
	});

	it('confirms stored ProjectFactories 082000 bundle uses object-fit:cover while resume-083100 uses object-fit:contain', () => {
		const readSrc = (rel: string) => {
			const p = join(ROOT, 'output/ember/opus/builds', rel, 'run-receipt.json');
			if (!existsSync(p)) return '';
			const r = JSON.parse(readFileSync(p, 'utf8'));
			const act = [...(r.actions ?? [])].reverse().find((a: { action?: string; request?: { part?: string } }) => a.action === 'module-tests:invoke' && typeof a.request?.part === 'string');
			return act ? (JSON.parse(act.request.part).files as Array<{ content: string }>).map((f) => f.content).join('\n') : '';
		};
		const broken = readSrc('082000/ProjectFactories');
		const fixed = readSrc('082000/ProjectFactories/resume-083100');
		if (broken && fixed) {
			expect(broken).toMatch(/object-fit:\s*cover/);
			expect(fixed).toMatch(/object-fit:\s*contain/);
			expect(fixed).not.toMatch(/object-fit:\s*cover/);
		}
	});

	it('exempts clickable button.ex-gallery-shot thumbnails inside ExplorerCaptureGallery, but still rejects ProjectFactories 082000 crops', () => {
		// Inside ExplorerCaptureGallery clickable preview button -> exempt
		expect(
			computeCroppedImageMetrics({
				selector: 'button.ex-gallery-shot > img',
				src: '/part-previews/sample-card-thumb.webp',
				objectFit: 'fill',
				borderRadius: '0px',
				hintText: 'ex-gallery-shot',
				inExplorerGalleryButton: true,
				naturalWidth: 770,
				naturalHeight: 770,
				boxWidth: 397,
				boxHeight: 397,
				visibleWidth: 397,
				visibleHeight: 300,
				clippedByAncestor: true
			})
		).toBeUndefined();

		// ProjectFactories 082000 tile preview (not inside ExplorerCaptureGallery button) -> still rejected
		const factoryCrop = computeCroppedImageMetrics({
			selector: 'div.tile-preview > img',
			src: '/part-previews/flow.webp',
			objectFit: 'cover',
			borderRadius: '8px',
			hintText: 'tile-preview',
			inExplorerGalleryButton: false,
			naturalWidth: 770,
			naturalHeight: 770,
			boxWidth: 397,
			boxHeight: 300,
			visibleWidth: 397,
			visibleHeight: 300,
			clippedByAncestor: false
		});
		expect(factoryCrop).toBeDefined();
		expect(factoryCrop!.hiddenPct).toBeGreaterThan(3);

		// button.ex-gallery-shot outside ExplorerCaptureGallery (inExplorerGalleryButton=false) -> still rejected
		expect(
			computeCroppedImageMetrics({
				selector: 'button.ex-gallery-shot > img',
				src: '/part-previews/sample-card-thumb.webp',
				objectFit: 'fill',
				borderRadius: '0px',
				hintText: 'ex-gallery-shot',
				inExplorerGalleryButton: false,
				naturalWidth: 770,
				naturalHeight: 770,
				boxWidth: 397,
				boxHeight: 397,
				visibleWidth: 397,
				visibleHeight: 300,
				clippedByAncestor: true
			})
		).toBeDefined();
	});
});
