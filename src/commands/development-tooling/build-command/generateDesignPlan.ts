// @harness-uid u_kw7hf3onif
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import type { Page } from '@playwright/test';
import type { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { ExpectedCliError } from '../../../core/errors';
import { toKebabCase } from '../../../helpers/strings/case';
import { designPlanCatalog } from './designPlanCatalog';
import { findPlanArtboard, inspectPlanBoard, type PlanNode } from './designPlanArtboard';
import { proposeDesignPlan, type ProposalInput } from './designPlanProposal';
import { bindParts, bindData } from './designPlanBindings';
import { renderPlan } from './planBuild';

type Board = NonNullable<Awaited<ReturnType<typeof findPlanArtboard>>>;
type Frame = {
	name: string;
	root: string;
	revision: string;
	board: Board;
	catalog: ProposalInput['catalog'];
};
type Measured = Awaited<ReturnType<typeof proposeDesignPlan>>;

export async function generateDesignPlan(
	name: string,
	root: string,
	base: CommitTreeAdapter,
	budget: number
) {
	const board = await findPlanArtboard(base, name);
	if (!board) throw new ExpectedCliError('No matching committed design artboard for ' + name);
	const catalog = await designPlanCatalog(root, name, base, board.title);
	const frame = { name, root, revision: base.revision, board, catalog };
	const cwd = await mkdtemp(join(tmpdir(), 'harness-plan-model-'));
	try {
		return await inspectPlanBoard(root, board.html, async (page, nodes) => {
			const folder = join(root, 'output/build-plans', toKebabCase(name));
			await mkdir(folder, { recursive: true });
			const run = await mkdtemp(join(folder, 'run-'));
			const input = {
				name,
				nodes: nodes.map(({ selector: _selector, ...node }) => node),
				catalog,
				cwd,
				budget
			};
			const measured = await proposeAndValidate(input, nodes.length, run);
			const crops = await captureParts(page, nodes, measured, run);
			const result = renderGenerated(frame, measured, run);
			await writeFile(
				join(run, 'run.json'),
				JSON.stringify(
					{ result, proposal: measured.proposal, crops, attempts: measured.attempts },
					null,
					2
				) + '\n'
			);
			return result;
		});
	} finally {
		await rm(cwd, { recursive: true, force: true });
	}
}

async function proposeAndValidate(input: ProposalInput, count: number, run: string) {
	const attempts: Measured['measurement'][] = [];
	let feedback = '',
		cost = 0;
	for (let i = 0; i < 2; i++) {
		const next = await proposeDesignPlan({ ...input, budget: input.budget - cost, feedback });
		attempts.push(next.measurement);
		cost += next.measurement.costUsd;
		await writeFile(
			join(run, 'proposal-' + (i + 1) + '.json'),
			JSON.stringify(next, null, 2) + '\n'
		);
		try {
			const bindings = bindParts(next.proposal, input.catalog, count);
			return {
				...next,
				bindings,
				attempts,
				measurement: {
					...next.measurement,
					costUsd: cost,
					minutes: attempts.reduce((sum, a) => sum + a.minutes, 0)
				}
			};
		} catch (err) {
			if (!(err instanceof ExpectedCliError) || i === 1 || cost >= input.budget) throw err;
			feedback = err.message;
			console.error('Retrying the same model after validation failed: ' + feedback);
		}
	}
	throw new ExpectedCliError('No validated plan within budget.');
}

type Validated = Awaited<ReturnType<typeof proposeAndValidate>>;
async function captureParts(
	page: Page,
	nodes: PlanNode[],
	{ proposal, bindings }: Validated,
	run: string
) {
	const crops = [];
	for (const [i, p] of proposal.parts.entries()) {
		const id = bindings.ids[i],
			image = bindings.parts[id].image,
			element = nodes[p.node];
		const { selector } = element;
		const bytes = await page.locator(selector).screenshot({ path: join(run, image) });
		crops.push({
			id,
			image,
			selector,
			element,
			sha256: createHash('sha256').update(bytes).digest('hex')
		});
	}
	return crops;
}

function renderGenerated(
	{ name, root, revision, board, catalog }: Frame,
	{ proposal, measurement, bindings }: Validated,
	run: string
) {
	const data = bindData(proposal, catalog);
	const info = {
		folder: relative(root, run),
		artboard: board.path,
		sourceRevision: catalog.tree.revision,
		designRevision: revision,
		parts: bindings.parts,
		data,
		visiblePictures: new Set(Object.values(bindings.parts).map((p) => p.image)),
		imageBase: run
	};
	const plan = renderPlan({
		kind: 'page',
		name,
		base: revision,
		source: catalog.tree.revision,
		target: catalog.target,
		entries: catalog.entries,
		scope: new Set(bindings.ids),
		declared: bindings.ids.filter((_, i) => proposal.parts[i].status !== 'reuse'),
		approvedInput: false,
		details: info
	});
	const result = {
		...plan,
		costUsd: measurement.costUsd,
		generation: { ...measurement, artboard: board.path, artboardBlob: board.blob },
		imageBase: run
	};
	return result;
}
