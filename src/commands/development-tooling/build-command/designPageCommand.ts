// @harness-uid u_kw7hf3onif
import { designTarget } from './designPlanModes';
import { trackerBuildCall } from './buildTracker';
import { designCanvasPublisher } from './designCanvasPublish';
import { mockDesignModel, mockDesignPublisher, mockDesignTracker } from './designDrawMock';
import { savedPageDesign } from './designDrawSources';
import { drawPageDesign } from './designPageDraw';
import { findReviewFeedback } from './reviewFeedback';
import type { BuildOptions } from './buildStages.types';
import type { PageDesignReceipt } from './designPageDraw.types';

const mockLine = 'MOCK: fake drawer, vision review, tracker and publisher; no model called, USD 0.';

/** The approved design a page already has; skipped when reworking an unapproved redraw or feedback. */
async function approved(name: string, options: BuildOptions) {
	if (options.mock) {
		const saved = await savedPageDesign(process.cwd(), name);
		if (!saved) return undefined;
		const { artboards, manifest } = saved;
		const kept = { mode: 'design', status: 'approved', generation: 'skipped', costUsd: 0 };
		return { ...kept, mock: mockLine, artboards, manifest };
	}
	const saved = await designTarget('page', name, options);
	if (!saved) return undefined;
	const manifest = await savedPageDesign(process.cwd(), name);
	const rework = await findReviewFeedback(trackerBuildCall, {
		kind: 'design',
		name,
		itemId: options.from
	});
	if (rework && rework.previousCommit !== manifest?.revision) return undefined;
	return saved;
}

async function drawLive(name: string, options: BuildOptions) {
	const root = process.cwd();
	const publisher = designCanvasPublisher(root);
	return drawPageDesign(root, name, options, { call: trackerBuildCall, publisher });
}

async function drawMock(name: string, options: BuildOptions) {
	const tracker = mockDesignTracker();
	const receipt = await drawPageDesign(process.cwd(), name, options, {
		call: tracker.call,
		publisher: mockDesignPublisher,
		model: mockDesignModel(process.env.HARNESS_BUILD_MOCK_SCENARIO ?? 'success'),
		compareReferences: false,
		mock: mockLine
	});
	return { ...receipt, tracker: tracker.calls };
}

/**
 * `harness design page`: an approved design is kept unless --redraw asks otherwise; without one
 * the page is drawn unattended. A run that did not pass prints its receipt and fails.
 */
export async function designPage(name: string, options: BuildOptions) {
	const kept = options.redraw || options.feedback ? undefined : await approved(name, options);
	if (kept) return kept;
	const receipt = await (options.mock ? drawMock : drawLive)(name, options);
	const whole = [options.json, options.verbose, receipt.status === 'blocked'].some(Boolean);
	return whole ? receipt : formatPageDesign(receipt);
}

function formatPageDesign(receipt: PageDesignReceipt) {
	const { page, costUsd, budgetUsd, fixRounds, artboards, pictures, review } = receipt;
	return [
		...(receipt.mock ? [receipt.mock, ''] : []),
		`${page} — drawn for review (USD ${costUsd.toFixed(2)} of ${budgetUsd}, ${fixRounds} fix rounds)`,
		'Artboard | Size | Source',
		'--- | --- | ---',
		...artboards.map((a) => [a.name, a.size, a.path].join(' | ')),
		'',
		...pictures,
		'',
		`Review asked on ${review!.item}: ${review!.question}`
	].join('\n');
}
