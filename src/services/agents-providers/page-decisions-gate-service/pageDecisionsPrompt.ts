import type {
	DecisionAnswer,
	DecisionInputPart,
	DecisionQuestion
} from '../gemini-decisions-service/geminiDecisions.types';
import type { PageDefectCode, PageGateInput } from '../PageDecisionsGateService.types';

export const DEFAULT_PASS_THRESHOLD = 0.5;
export const DEFAULT_MIN_CONFIDENCE = 0.6;

const DEFECT_REASONS: Record<PageDefectCode, string> = {
	none: 'Built page matches the approved prototype and page contract across all viewports.',
	layout_or_overflow:
		'Layout, alignment, or responsive viewport structure diverges from prototype.',
	missing_contract_section: 'One or more required contract components or sections are missing.',
	wrong_page_or_state:
		'Rendered page or state does not match the target route and prototype state.',
	style_or_copy_drift:
		'Visual styling, tokens, or copy drift materially from the approved prototype.',
	broken_or_blank_render: 'Built screenshot is blank, clipped, or visibly broken.',
	low_confidence: 'Decision confidence is below the fail-closed threshold; manual review required.'
};

export const PAGE_GATE_QUESTIONS: Record<string, DecisionQuestion> = {
	matches_prototype_and_contract: {
		type: 'noul',
		instructions:
			'Does this built page match the approved prototype across every provided device viewport and satisfy the page contract?'
	},
	primary_defect: {
		type: 'choice',
		instructions:
			'If the built page fails to match the prototype or contract, select the single most important defect category; otherwise select none.',
		criteria: {
			none: 'No material defect; page matches prototype and contract.',
			layout_or_overflow: 'Layout misalignment, clipping, overflow, or wrong viewport composition.',
			missing_contract_section: 'Missing required components, controls, or sections from contract.',
			wrong_page_or_state: 'Wrong page route or wrong UI state rendered compared to prototype.',
			style_or_copy_drift: 'Material color, typography, token, or copy mismatch.',
			broken_or_blank_render: 'Blank screen, broken image/render, or unreadable surface.'
		}
	}
};

export function buildPageGateInputParts(page: PageGateInput): DecisionInputPart[] {
	const state = page.state ?? 'default';
	const viewportList = page.viewports.map((v) => v.viewport).join(', ');
	const parts: DecisionInputPart[] = [
		{
			type: 'text',
			text: [
				`Page: ${page.pageName} (${page.pageId})`,
				`Route: ${page.route}`,
				`State: ${state}`,
				`Viewports: ${viewportList}`,
				`Page contract:\n${page.contractSummary}`,
				'For each viewport below, the approved prototype image is followed by the built screenshot.'
			].join('\n')
		}
	];
	for (const shot of page.viewports) {
		parts.push({ type: 'text', text: `[${shot.viewport}] Approved prototype:` });
		parts.push({ type: 'image', data: shot.prototypePngBase64, mime_type: 'image/png' });
		parts.push({ type: 'text', text: `[${shot.viewport}] Built screenshot:` });
		parts.push({ type: 'image', data: shot.builtPngBase64, mime_type: 'image/png' });
	}
	return parts;
}

function parseDefectCode(choice: string | undefined): PageDefectCode {
	if (choice && choice in DEFECT_REASONS && choice !== 'none') {
		return choice as PageDefectCode;
	}
	return 'layout_or_overflow';
}

export function interpretPageDecision(
	answers: Record<string, DecisionAnswer>,
	thresholds: { passThreshold: number; minConfidence: number }
): {
	passed: boolean;
	yesNo: 'yes' | 'no';
	probability: number;
	confidence: number;
	defectCode: PageDefectCode;
	reason: string;
} {
	const match = answers.matches_prototype_and_contract;
	const probability = match?.noul ?? 0;
	const confidence = match?.confidence ?? 0;
	if (confidence < thresholds.minConfidence) {
		return {
			passed: false,
			yesNo: 'no',
			probability,
			confidence,
			defectCode: 'low_confidence',
			reason: `${DEFECT_REASONS.low_confidence} (p=${probability.toFixed(2)}, conf=${confidence.toFixed(2)})`
		};
	}
	if (probability >= thresholds.passThreshold) {
		return {
			passed: true,
			yesNo: 'yes',
			probability,
			confidence,
			defectCode: 'none',
			reason: DEFECT_REASONS.none
		};
	}
	const defectCode = parseDefectCode(answers.primary_defect?.choice);
	return {
		passed: false,
		yesNo: 'no',
		probability,
		confidence,
		defectCode,
		reason: `${DEFECT_REASONS[defectCode]} (p=${probability.toFixed(2)}, conf=${confidence.toFixed(2)})`
	};
}
