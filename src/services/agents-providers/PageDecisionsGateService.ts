import {
	createFakeIssueOpener,
	createTrackerIssueOpener
} from '../../commands/development-tooling/factory-command/factoryBuildIssue';
import type {
	FactoryBuildIssue,
	FactoryIssueOpener
} from '../../commands/development-tooling/factory-command/factoryBuild.types';
import { GeminiDecisionsService } from './GeminiDecisionsService';
import { GeminiDecisionsError } from './gemini-decisions-service/geminiDecisionsError';
import {
	buildPageGateInputParts,
	DEFAULT_MIN_CONFIDENCE,
	DEFAULT_PASS_THRESHOLD,
	interpretPageDecision,
	PAGE_GATE_QUESTIONS
} from './page-decisions-gate-service/pageDecisionsPrompt';
import type {
	PageDecisionsGateOptions,
	PageGateInput,
	PageGateSummary,
	PageGateVerdict
} from './PageDecisionsGateService.types';

function validatePageInput(page: PageGateInput): void {
	if (!page.pageName.trim() || !page.contractSummary.trim() || page.viewports.length === 0) {
		throw new GeminiDecisionsError(
			`Page gate input for "${page.pageId || 'unknown'}" requires pageName, contractSummary, and at least one viewport.`,
			'INVALID_REQUEST'
		);
	}
}

function resolveIssueOpener(options: PageDecisionsGateOptions, mock: boolean): FactoryIssueOpener {
	if (options.issueOpener) return options.issueOpener;
	return mock ? createFakeIssueOpener() : createTrackerIssueOpener();
}

/** Yes/no Gemini Decisions API gate verifying built Harness app pages against prototypes and contracts. */
export class PageDecisionsGateService {
	private readonly decisions: GeminiDecisionsService;
	private readonly passThreshold: number;
	private readonly minConfidence: number;
	private readonly fileFixItems: boolean;
	private readonly issueOpener: FactoryIssueOpener;
	private readonly trial: string;
	private readonly mock: boolean;

	constructor(options: PageDecisionsGateOptions = {}) {
		this.mock = options.mock ?? process.env.HARNESS_DECISIONS_MOCK === '1';
		this.decisions = new GeminiDecisionsService(options);
		this.passThreshold = options.passThreshold ?? DEFAULT_PASS_THRESHOLD;
		this.minConfidence = options.minConfidence ?? DEFAULT_MIN_CONFIDENCE;
		this.fileFixItems = options.fileFixItems ?? true;
		this.issueOpener = resolveIssueOpener(options, this.mock);
		this.trial = options.trial ?? 'page-decisions-gate';
	}

	async checkPage(input: PageGateInput): Promise<PageGateVerdict> {
		validatePageInput(input);
		const state = input.state ?? 'default';
		const response = await this.decisions.decide({
			trial: this.trial,
			input: buildPageGateInputParts(input),
			questions: PAGE_GATE_QUESTIONS
		});
		const judged = interpretPageDecision(response.answers, {
			passThreshold: this.passThreshold,
			minConfidence: this.minConfidence
		});
		const fixItem = await this.maybeFileFixItem(input, state, judged.passed, judged.reason);
		return {
			pageId: input.pageId,
			pageName: input.pageName,
			route: input.route,
			state,
			...judged,
			...(fixItem ? { fixItem } : {}),
			inputTokens: response.inputTokens,
			estimatedUsd: response.estimatedUsd,
			latencyMs: response.latencyMs,
			mock: response.mock
		};
	}

	async checkPages(inputs: readonly PageGateInput[]): Promise<PageGateSummary> {
		if (inputs.length === 0) {
			throw new GeminiDecisionsError('Page gate requires at least one page.', 'INVALID_REQUEST');
		}
		const verdicts: PageGateVerdict[] = [];
		const fixItems: FactoryBuildIssue[] = [];
		for (const input of inputs) {
			const verdict = await this.checkPage(input);
			verdicts.push(verdict);
			if (verdict.fixItem) fixItems.push(verdict.fixItem);
		}
		const passedPages = verdicts.filter((v) => v.passed).length;
		const totalInputTokens = verdicts.reduce((sum, v) => sum + v.inputTokens, 0);
		const totalEstimatedUsd = Number(
			verdicts.reduce((sum, v) => sum + v.estimatedUsd, 0).toFixed(8)
		);
		const monthlySpendUsd = await this.decisions.getMonthlySpendUsd();
		return {
			passed: passedPages === verdicts.length,
			mock: this.mock,
			totalPages: verdicts.length,
			passedPages,
			failedPages: verdicts.length - passedPages,
			totalInputTokens,
			totalEstimatedUsd,
			monthlySpendUsd,
			verdicts,
			fixItems
		};
	}

	private async maybeFileFixItem(
		input: PageGateInput,
		state: string,
		passed: boolean,
		reason: string
	): Promise<FactoryBuildIssue | undefined> {
		if (passed || !this.fileFixItems) return undefined;
		const viewports = input.viewports.map((v) => v.viewport).join(', ');
		const title = `Fix page ${input.pageName} (${input.route})`;
		const detail = `State=${state}; viewports=[${viewports}]; ${reason}`;
		return this.issueOpener.open(title, detail);
	}
}
