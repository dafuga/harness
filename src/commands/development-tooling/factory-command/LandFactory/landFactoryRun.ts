import { join } from 'node:path';
import { z } from 'zod';
import { withTrackerRunMark } from '../../../../adapters/projects-sessions/tracker-run-mark-adapter/trackerRunMark';
import { createLandGitAdapter } from '../../../../workflows/projects-sessions/land-pull-request/landGitAdapter';
import type { FactoryOutsideAdapter } from '../factoryRun.types';
import { hostOutsideAdapter } from '../factoryRunAdapters';
import { builtinFactoryRoot } from '../factoryRunLoad';
import { runFactory } from '../factoryRunRunner';
import type { LandFactoryRequest, LandFactoryResult } from './landFactoryRun.types';

const receiptSchema = z.looseObject({
	status: z.enum(['merged', 'blocked', 'retry']),
	mergeCommit: z.string().nullable(),
	note: z.string()
});
const maxAttempts = 4;

/** An interrupted landing still gives its checkout back. */
function releaseOnSignal(release: () => Promise<void>) {
	const stop = () => void release().finally(() => process.exit(130));
	process.once('SIGINT', stop);
	process.once('SIGTERM', stop);
	return () => {
		process.off('SIGINT', stop);
		process.off('SIGTERM', stop);
	};
}

/** Where units may run is the caller's choice, so it joins the engine request here. */
function withShare(adapter: FactoryOutsideAdapter, share?: string): FactoryOutsideAdapter {
	return (family, action, request) =>
		adapter(family, action, family === 'unit-engine' ? { ...request, share } : request);
}

/** Run LandFactory once. A stopped run never counts as merged. */
async function attempt(request: LandFactoryRequest, outside?: FactoryOutsideAdapter) {
	const { mode, root = process.cwd(), ...inputs } = request;
	const built = builtinFactoryRoot();
	const outDir = join(root, '.cache/harness/land', inputs.pr ? String(inputs.pr) : 'sweep');
	const steps: Record<string, number> = {};
	let last = performance.now();
	let worktree: string | undefined;
	let receipt: unknown;
	const release = async () => {
		const used = worktree;
		worktree = undefined;
		if (used && !outside) await createLandGitAdapter(root).removeWorktree(used);
	};
	const ignoreSignals = releaseOnSignal(release);
	try {
		const run = await runFactory('LandFactory', {
			root,
			outDir,
			flow: mode,
			planPath: join(built, 'designs/factories/LandFactory/factory.json'),
			stepsDir: join(built, 'output/built-factories/LandFactory/steps'),
			outsideAdapter: withShare(outside ?? hostOutsideAdapter(root, outDir), inputs.share),
			inputs: { mode, ...inputs },
			onStepOutput: (id, outputs) => {
				steps[id] = Math.round(performance.now() - last);
				last = performance.now();
				if (id === 'read-change')
					worktree = z.object({ change: z.object({ worktree: z.string() }) }).safeParse(outputs)
						.data?.change.worktree;
				if (id === 'record-receipt') receipt = outputs.receipt;
			}
		});
		const failed = run.steps.find((step) => step.status === 'failed');
		const parsed = receiptSchema.safeParse(receipt);
		if (failed || !parsed.success) {
			const note = failed ? `${failed.stepId}: ${failed.error}` : 'LandFactory returned no receipt';
			return { status: 'refused' as const, mergeCommit: null, note, steps };
		}
		return { ...parsed.data, steps };
	} finally {
		ignoreSignals();
		await release();
	}
}

/** Run LandFactory, and again with the new commits each time something moved. */
export async function runLandFactory(
	request: LandFactoryRequest,
	outside?: FactoryOutsideAdapter
): Promise<LandFactoryResult> {
	for (let attempts = 1; ; attempts++) {
		const result = await withTrackerRunMark(() => attempt(request, outside));
		if (result.status !== 'retry' || attempts === maxAttempts) return { ...result, attempts };
	}
}
