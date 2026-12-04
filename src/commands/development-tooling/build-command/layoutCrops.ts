// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import { replaceCrop, savePicture, type DesignPicture } from './designPlanPictures';
import { rectUnion } from './designCropCandidates';
import type { CropRect } from './designCropCandidates.types';
import { paddedCropBoxes } from './paddedCropBoxes';
import { hasVisibleDetail } from './designCropSheet';
import type { Visual } from './checkDesignPlan.types';
import type {
	CapturedBoard,
	LayoutCropContext,
	LayoutSlot,
	PlannedLayout
} from './layoutParts.types';
import { discoverExistingLayouts, matchLayoutParts } from './layoutCatalog';
import { discoverRepoModules } from './moduleCatalog';
import type { BoardDesign } from './designPlanStages.types';
import type { Design } from './generateDesignPlan.types';
import { showArtboard } from './designPlanArtboard';

/** Resolves detected layout landmarks across desktop + phone artboards and captures their crops. */
export async function preparePageLayouts(
	ctx: { page: Page; root: string; name: string; run: string },
	design: Design,
	boards: (BoardDesign & CapturedBoard)[]
) {
	const primary = boards[0];
	const existingLayouts = await discoverExistingLayouts(
		ctx.root,
		ctx.name,
		design.library.map((l) => l.name)
	);
	const visibleText = primary.elements
		.map((e) => e.text)
		.filter(Boolean)
		.join(' ')
		.slice(0, 600);
	const repoModules = await discoverRepoModules(ctx.root, ctx.name, visibleText);
	primary.repoModules = repoModules;
	const seenRoles = new Set(primary.detectedLayouts.map((l) => l.layoutRole));
	const phoneLayouts = boards
		.slice(1)
		.flatMap((b) => b.detectedLayouts)
		.filter((l) => !seenRoles.has(l.layoutRole) && (seenRoles.add(l.layoutRole), true));
	const detected = [...primary.detectedLayouts, ...phoneLayouts];
	primary.layouts = matchLayoutParts(detected, existingLayouts, ctx.name);
	const layoutCrops = await captureLayoutCrops(
		{ page: ctx.page, boards, run: ctx.run },
		primary.layouts
	);
	await showArtboard(ctx.page, primary.html);
	return { existingLayouts, layoutCrops, repoModules };
}

/** Captures a clean unoccluded backdrop image when a modal dialog sits above shell landmarks. */
async function backdropBoard(page: Page, board: CapturedBoard): Promise<DesignPicture> {
	await showArtboard(page, board.html);
	await page.evaluate(() => {
		const sel =
			'[role="dialog"],[role="alertdialog"],dialog[open],[aria-modal="true"],.psheet,[data-harness-landmark="dialog"],[class*="scrim"],[class*="backdrop"],[class*="overlay"]';
		for (const el of globalThis.document.body.querySelectorAll(sel)) {
			const h = el as unknown as { style: { visibility: string }; dataset: Record<string, string> };
			h.dataset.harnessPrevVis = h.style.visibility;
			h.style.visibility = 'hidden';
		}
	});
	try {
		return { ...board.picture, bytes: await page.screenshot({ animations: 'disabled' }) };
	} finally {
		await page.evaluate(() => {
			for (const el of globalThis.document.body.querySelectorAll('[data-harness-prev-vis]')) {
				const h = el as unknown as {
					style: { visibility: string };
					dataset: Record<string, string>;
				};
				h.style.visibility = h.dataset.harnessPrevVis ?? '';
				delete h.dataset.harnessPrevVis;
			}
		});
	}
}

async function drawSlotOnCanvas(args: {
	src: string;
	frame: CropRect;
	slot: LayoutSlot;
	label: string;
}) {
	const { src, frame, slot, label } = args;
	const img = new globalThis.Image();
	img.src = 'data:image/png;base64,' + src;
	await img.decode();
	const canvas = globalThis.document.createElement('canvas');
	canvas.width = Math.max(1, frame.width);
	canvas.height = Math.max(1, frame.height);
	const g = canvas.getContext('2d')!;
	g.fillStyle = '#ffffff';
	g.fillRect(0, 0, canvas.width, canvas.height);
	g.drawImage(img, frame.x, frame.y, frame.width, frame.height, 0, 0, frame.width, frame.height);
	const [sx, sy] = [slot.x - frame.x, slot.y - frame.y];
	g.fillStyle = '#f6f5f0';
	g.fillRect(sx, sy, slot.width, slot.height);
	g.save();
	g.strokeStyle = '#9ca3af';
	g.lineWidth = 2;
	g.setLineDash([10, 8]);
	const inset = Math.min(8, Math.floor(Math.min(slot.width, slot.height) / 6));
	g.strokeRect(
		sx + inset,
		sy + inset,
		Math.max(4, slot.width - inset * 2),
		Math.max(4, slot.height - inset * 2)
	);
	g.restore();
	g.fillStyle = '#6b7280';
	g.font = '600 22px sans-serif';
	g.textAlign = 'center';
	g.textBaseline = 'middle';
	g.fillText(label, sx + slot.width / 2, sy + slot.height / 2);
	return canvas.toDataURL('image/png').split(',')[1];
}

/** Draws a layout in its frame with a dashed placeholder labelled 'page content' / 'dialog body'. */
async function renderLayoutWithSlot(
	ctx: LayoutCropContext,
	source: DesignPicture,
	layout: PlannedLayout,
	slot: LayoutSlot
) {
	const frame = rectUnion([layout.rect, slot]);
	const label = slot.name === 'page-content' ? 'page content' : 'dialog body';
	const encoded = await ctx.page.evaluate(drawSlotOnCanvas, {
		src: source.bytes.toString('base64'),
		frame,
		slot,
		label
	});
	const saved = await savePicture(
		ctx.run,
		layout.image,
		layout.name,
		Buffer.from(encoded, 'base64')
	);
	return { ...saved, x: frame.x, y: frame.y };
}

async function captureSingleLayout(
	ctx: LayoutCropContext,
	layout: PlannedLayout,
	backdropCache: Map<number, DesignPicture>
) {
	const board = ctx.boards[layout.artboardIndex] ?? ctx.boards[0];
	let source = board.picture;
	if (layout.backdrop) {
		const cached =
			backdropCache.get(layout.artboardIndex) ?? (await backdropBoard(ctx.page, board));
		backdropCache.set(layout.artboardIndex, cached);
		source = cached;
	}
	if (layout.slot) return renderLayoutWithSlot(ctx, source, layout, layout.slot);
	const boxes =
		layout.backdrop || layout.artboardIndex > 0
			? [layout.rect]
			: paddedCropBoxes(board.elements, [layout.rect], board.picture);
	return replaceCrop(ctx.page, source, { name: layout.name, file: layout.image, boxes }, ctx.run);
}

/** Cuts verified crop PNGs (with dashed slot placeholders where applicable) for every layout row. */
export async function captureLayoutCrops(ctx: LayoutCropContext, layouts: PlannedLayout[]) {
	const pictures: DesignPicture[] = [];
	const visual: Visual[] = [];
	const backdropCache = new Map<number, DesignPicture>();
	for (const layout of layouts) {
		const picture = await captureSingleLayout(ctx, layout, backdropCache);
		const ok = await hasVisibleDetail(ctx.page, picture);
		pictures.push(picture);
		visual.push({
			name: layout.name,
			image: picture.file,
			elementIds: [layout.elementId],
			separate: false,
			backdrop: layout.backdrop || Boolean(layout.slot) || layout.artboardIndex > 0,
			verdict: ok ? 'OK' : 'rejected',
			model: 'layout-landmark',
			reason: ok
				? `Detected ${layout.layoutRole} layout component (${layout.id}) at ${layout.elementId}.`
				: `Layout crop ${layout.name} was blank or uniform.`,
			sha256: picture.sha256
		});
	}
	return { pictures, visual };
}
