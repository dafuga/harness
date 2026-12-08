// @harness-uid u_mivrfzcqpq
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import {
	factorySpecSchema,
	type FactorySpec,
	type FactorySpecInput
} from '../../../../packages/factory-runtime/src';
import { structuredDesignCall } from '../../../adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import { ExpectedCliError } from '../../../core/errors';
import type {
	FactoryDesignModelCaller,
	FactoryDesignOptions,
	FactoryDesignReceipt
} from './factoryDesign.types';
import { checkFactoryDesign } from './factoryDesignCheck';
import { assertMockFactoryDesignSafe, buildMockFactorySpec } from './factoryDesignMock';
import { emitAndReviewFactoryDesign } from './factoryDesignReview';

export const FACTORY_DESIGN_MODEL = 'claude-haiku-5-5' as const;
export const FACTORY_DESIGN_EFFORT = 'max' as const;
export const FACTORY_DESIGN_MAX_FIX_ROUNDS = 2;

export { checkFactoryDesign } from './factoryDesignCheck';
export { renderFactoryDesignDiagrams } from './factoryDesignDiagrams';

const FACTORY_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const finalReaderSchema = z.object({ approved: z.boolean(), notes: z.array(z.string()) });

function defaultLiveCaller(cwd: string): FactoryDesignModelCaller {
	return async (request) => {
		const res = await structuredDesignCall(cwd, {
			model: FACTORY_DESIGN_MODEL,
			effort: FACTORY_DESIGN_EFFORT,
			prompt: request.prompt,
			schema: request.schema,
			budget: request.maxBudgetUsd,
			signal: AbortSignal.timeout(120_000)
		});
		return { model: res.model, costUsd: res.costUsd, data: res.data };
	};
}

function readBrief(root: string, options: FactoryDesignOptions): string {
	if (options.specPath) return readFileSync(resolve(root, options.specPath), 'utf8').trim();
	const trimmed = options.goal?.trim();
	return trimmed && trimmed.length > 0 ? trimmed : 'Draw a complete v1 factory specification.';
}

async function resolveLiveSpec(
	name: string,
	root: string,
	budgetUsd: number,
	options: FactoryDesignOptions
): Promise<{ spec: FactorySpec; costUsd: number; selfFixRounds: number; notes: string[] }> {
	const caller = options.modelCaller ?? defaultLiveCaller(root);
	const initial = await caller({
		role: 'draw',
		model: FACTORY_DESIGN_MODEL,
		effort: FACTORY_DESIGN_EFFORT,
		prompt: `Draw factory.json v1 for factory "${name}" from this brief:\n${readBrief(root, options)}`,
		schema: factorySpecSchema,
		maxBudgetUsd: budgetUsd
	});
	let costUsd = initial.costUsd;
	let selfFixRounds = 0;
	let check = checkFactoryDesign(initial.data as FactorySpecInput, { examples: options.examples });
	while (!check.valid && selfFixRounds < FACTORY_DESIGN_MAX_FIX_ROUNDS && costUsd < budgetUsd) {
		selfFixRounds += 1;
		const fix = await caller({
			role: 'self-fix',
			model: FACTORY_DESIGN_MODEL,
			effort: FACTORY_DESIGN_EFFORT,
			prompt: `Fix these factory.json v1 self-check issues for "${name}":\n${JSON.stringify(check.issues)}`,
			schema: factorySpecSchema,
			maxBudgetUsd: Math.max(0.01, budgetUsd - costUsd)
		});
		costUsd += fix.costUsd;
		check = checkFactoryDesign(fix.data as FactorySpecInput, { examples: options.examples });
	}
	if (!check.valid || !check.spec) {
		throw new ExpectedCliError(
			`Factory self-check failed after ${selfFixRounds} fix round(s): ${check.issues.map((i) => i.message).join('; ')}`
		);
	}
	const reader = await caller({
		role: 'final-reader',
		model: FACTORY_DESIGN_MODEL,
		effort: FACTORY_DESIGN_EFFORT,
		prompt: `Review factory.json v1 for "${name}" and confirm readiness:\n${JSON.stringify(check.spec)}`,
		schema: finalReaderSchema,
		maxBudgetUsd: Math.max(0.01, budgetUsd - costUsd)
	});
	costUsd += reader.costUsd;
	const readerData = reader.data as { notes?: string[] } | undefined;
	return {
		spec: check.spec,
		costUsd,
		selfFixRounds,
		notes: readerData?.notes ?? ['Final reader review completed.']
	};
}

async function resolveFactorySpec(
	name: string,
	root: string,
	budgetUsd: number,
	options: FactoryDesignOptions
) {
	const env = options.env ?? process.env;
	if (options.mock !== true && env.HARNESS_BUILD_MOCK !== '1') {
		return resolveLiveSpec(name, root, budgetUsd, options);
	}
	assertMockFactoryDesignSafe(options);
	const check = checkFactoryDesign(buildMockFactorySpec(root, name, options.goal), {
		examples: options.examples
	});
	if (!check.valid || !check.spec) {
		throw new ExpectedCliError(
			`Factory self-check failed: ${check.issues.map((i) => i.message).join('; ')}`
		);
	}
	return {
		spec: check.spec,
		costUsd: 0,
		selfFixRounds: 0,
		notes: ['MOCK final reader (claude-haiku-5-5 max): all self-checks passed.']
	};
}

function validateArgs(name: string, options: FactoryDesignOptions) {
	if (!FACTORY_NAME_PATTERN.test(name)) {
		throw new ExpectedCliError(
			'Factory name must start with a letter and use letters, digits, dashes, or underscores.'
		);
	}
	const budgetUsd = options.budgetUsd ?? 2;
	if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) {
		throw new ExpectedCliError('Factory design budget must be positive.');
	}
	const env = options.env ?? process.env;
	return {
		root: resolve(options.root ?? process.cwd()),
		mock: options.mock === true || env.HARNESS_BUILD_MOCK === '1',
		budgetUsd
	};
}

/** Run `harness design factory <Name>` end-to-end in live or offline mock mode. */
export async function runFactoryDesign(
	name: string,
	options: FactoryDesignOptions = {}
): Promise<FactoryDesignReceipt> {
	const { root, mock, budgetUsd } = validateArgs(name, options);
	const resolved = await resolveFactorySpec(name, root, budgetUsd, options);
	const out = await emitAndReviewFactoryDesign(name, root, resolved.spec, {
		mock,
		outDir: options.outDir,
		skipPngRender: options.skipPngRender,
		reviewGate: options.reviewGate
	});
	return {
		mode: mock ? 'MOCK' : 'LIVE',
		name,
		model: FACTORY_DESIGN_MODEL,
		effort: FACTORY_DESIGN_EFFORT,
		factoryPath: out.factoryPath,
		blob: out.blob,
		commit: out.commit,
		costUsd: mock ? 0 : resolved.costUsd,
		selfFixRounds: resolved.selfFixRounds,
		selfCheck: { valid: true, issues: [], spec: resolved.spec },
		diagramPaths: out.rendered.diagramPaths,
		sheetHtmlPath: out.rendered.sheetHtmlPath,
		sheetPngPaths: out.rendered.sheetPngPaths,
		review: out.review,
		finalReaderNotes: resolved.notes
	};
}
