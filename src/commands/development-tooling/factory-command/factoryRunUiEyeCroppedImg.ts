import type { Page } from '@playwright/test';
import type { CroppedImageRecord, RenderedDomSnapshot } from './factoryRunUiEyeChecks.types';

const AVATAR_OR_ICON_RE = /(?:avatar|icon|mark|glyph|logo)/i;
const CROP_THRESHOLD_PCT = 3;

function isRoundBox(rawRadius: string, w: number, h: number): boolean {
	const rPx = parseFloat(rawRadius) || 0;
	if (rPx <= 0) return false;
	if (rawRadius.includes('%')) return rPx >= 49;
	return rPx >= 999 || rPx >= Math.min(w, h) / 2 - 1;
}

/** Named exception: round avatars or icons up to 64px in both dimensions. */
export function isExemptAvatarOrIconImg(
	rawRadius: string,
	w: number,
	h: number,
	hintText: string
): boolean {
	if (w > 64.5 || h > 64.5) return false;
	return isRoundBox(rawRadius, w, h) || AVATAR_OR_ICON_RE.test(hintText);
}

/** Narrow named exception: clickable preview thumbnail inside ExplorerCaptureGallery that opens the full picture on click. */
export function isExemptExplorerGalleryThumb(inExplorerGalleryButton?: boolean): boolean {
	return inExplorerGalleryButton === true;
}

/** Compute hidden percentage (> 3% = cropped) from object-fit: cover and ancestor overflow clipping. */
export function computeCroppedImageMetrics(raw: {
	selector: string;
	src: string;
	objectFit: string;
	borderRadius: string;
	hintText: string;
	inExplorerGalleryButton?: boolean;
	naturalWidth: number;
	naturalHeight: number;
	boxWidth: number;
	boxHeight: number;
	visibleWidth: number;
	visibleHeight: number;
	clippedByAncestor: boolean;
}): CroppedImageRecord | undefined {
	const { naturalWidth, naturalHeight, boxWidth, boxHeight, visibleWidth, visibleHeight } = raw;
	if (naturalWidth <= 0 || naturalHeight <= 0 || boxWidth <= 0 || boxHeight <= 0) return undefined;
	if (isExemptAvatarOrIconImg(raw.borderRadius, boxWidth, boxHeight, raw.hintText)) return undefined;
	if (isExemptExplorerGalleryThumb(raw.inExplorerGalleryButton)) return undefined;

	let coverHiddenPct = 0;
	if (raw.objectFit === 'cover') {
		const natAspect = naturalWidth / naturalHeight;
		const boxAspect = boxWidth / boxHeight;
		coverHiddenPct = (1 - Math.min(boxAspect / natAspect, natAspect / boxAspect)) * 100;
	}

	let clipHiddenPct = 0;
	if (raw.clippedByAncestor) {
		const visRatioW = Math.max(0, Math.min(1, visibleWidth / boxWidth));
		const visRatioH = Math.max(0, Math.min(1, visibleHeight / boxHeight));
		clipHiddenPct = (1 - Math.min(visRatioW, visRatioH)) * 100;
	}

	const maxPct = Math.max(coverHiddenPct, clipHiddenPct);
	if (maxPct <= CROP_THRESHOLD_PCT) return undefined;
	const reason =
		coverHiddenPct > CROP_THRESHOLD_PCT && clipHiddenPct > CROP_THRESHOLD_PCT
			? 'object-fit: cover + ancestor overflow: hidden'
			: coverHiddenPct > CROP_THRESHOLD_PCT
				? 'object-fit: cover'
				: 'ancestor overflow: hidden';
	return {
		selector: raw.selector,
		src: raw.src,
		hiddenPct: Math.round(maxPct),
		reason,
		naturalWidth: Math.round(naturalWidth),
		naturalHeight: Math.round(naturalHeight),
		boxWidth: Math.round(boxWidth),
		boxHeight: Math.round(boxHeight)
	};
}

/** Collect visible <img> elements cropped by object-fit: cover or ancestor overflow: hidden (> 3%). */
export async function collectCroppedImagesMetrics(page: Page, part: string) {
	const raw = await page.evaluate((partName) => {
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const clsList = (el: Element | null) =>
			el && typeof (el as HTMLElement).className === 'string'
				? (el as HTMLElement).className.trim().split(/\s+/).filter(Boolean)
				: [];
		return Array.from(root.querySelectorAll('img')).flatMap((el) => {
			const img = el as HTMLImageElement;
			const cs = getComputedStyle(img);
			if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0) return [];
			if (!img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) return [];
			const r = img.getBoundingClientRect();
			if (r.width <= 0 || r.height <= 0) return [];
			let visLeft = r.left, visRight = r.right, visTop = r.top, visBottom = r.bottom;
			let clippedByAncestor = false;
			for (let cur = img.parentElement; cur && cur !== document.documentElement; cur = cur.parentElement) {
				const pcs = getComputedStyle(cur);
				const clipX = pcs.overflowX === 'hidden' || pcs.overflowX === 'clip';
				const clipY = pcs.overflowY === 'hidden' || pcs.overflowY === 'clip';
				if (!clipX && !clipY) continue;
				const pr = cur.getBoundingClientRect();
				if (clipX && (pr.left > visLeft + 1 || pr.right < visRight - 1)) {
					visLeft = Math.max(visLeft, pr.left);
					visRight = Math.min(visRight, pr.right);
					clippedByAncestor = true;
				}
				if (clipY && (pr.top > visTop + 1 || pr.bottom < visBottom - 1)) {
					visTop = Math.max(visTop, pr.top);
					visBottom = Math.min(visBottom, pr.bottom);
					clippedByAncestor = true;
				}
			}
			const selfCls = clsList(img).slice(0, 2).join('.');
			const self = `img${img.id ? '#' + img.id : ''}${selfCls ? '.' + selfCls : ''}`;
			const pCls = clsList(img.parentElement)[0];
			const inExplorerGalleryButton = Boolean(
				img.closest('button.ex-gallery-shot') &&
					img.closest('.ex-gallery-states, .ex-gallery-grid, .ex-gallery')
			);
			return [{
				selector: img.parentElement && pCls ? `${img.parentElement.tagName.toLowerCase()}.${pCls} > ${self}` : self,
				src: (img.getAttribute('src') ?? '').trim().slice(0, 120),
				objectFit: cs.objectFit,
				borderRadius: cs.borderRadius,
				hintText: `${clsList(img).join(' ')} ${clsList(img.parentElement).join(' ')} ${img.getAttribute('alt') ?? ''}`,
				inExplorerGalleryButton,
				naturalWidth: Number(img.naturalWidth),
				naturalHeight: Number(img.naturalHeight),
				boxWidth: r.width,
				boxHeight: r.height,
				visibleWidth: Math.max(0, visRight - visLeft),
				visibleHeight: Math.max(0, visBottom - visTop),
				clippedByAncestor
			}];
		});
	}, part);
	const croppedImages: CroppedImageRecord[] = [];
	for (const item of Array.isArray(raw) ? raw : []) {
		const hit = computeCroppedImageMetrics(item);
		if (hit) croppedImages.push(hit);
		if (croppedImages.length >= 4) break;
	}
	return { croppedImages };
}

/** Hard eye-check: refuse visible images cropped > 3% by object-fit: cover or ancestor overflow clipping. */
export function auditCroppedImagesIssues(snap: RenderedDomSnapshot, vp: string): string[] {
	const issues: string[] = [];
	for (const img of snap.croppedImages ?? []) {
		issues.push(
			`image is cropped (${img.hiddenPct} % hidden) on ${img.selector} at ${vp} (${img.reason}; natural ${img.naturalWidth}x${img.naturalHeight} in ${img.boxWidth}x${img.boxHeight}); use the picture's aspect-ratio and object-fit: contain`
		);
	}
	return issues;
}
