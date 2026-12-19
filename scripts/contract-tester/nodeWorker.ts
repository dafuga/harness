// @harness-uid u_oqv5hzjrxw
import { assertCall, prepareTarget, type PreparedTarget } from './callable';
import type { CaseResult, NodeCase } from './caseSchema.types';
import { executeCliCase } from './executeCliCase';
import {
	executeFailureCase,
	executeFlowReplayCase,
	executeTransitionCase
} from './executeLaneCase';
import { createFakeClock, type FakeClock } from './fakeClock';
import { fakeDependencies } from './fakeDependencies';
import { makeWorkspace } from './workspaceFixture';

export async function runNodeCase(test: NodeCase): Promise<CaseResult> {
	const start = performance.now();
	const clock = createFakeClock('clock' in test && test.clock ? test.clock.startMs : 0);
	const fakes = fakeDependencies(test, clock);
	const result = (status: CaseResult['status'], detail?: string): CaseResult => {
		const callLog = fakes.callLog();
		const clockLog = clock.log();
		return {
			id: test.id,
			kind: test.kind,
			status,
			detail,
			...(callLog.length > 0 ? { callLog } : {}),
			...(clockLog.length > 0 ? { clockLog } : {}),
			ms: performance.now() - start
		};
	};
	let workspace: Awaited<ReturnType<typeof makeWorkspace>>;
	try {
		workspace = await makeWorkspace(test);
		const prepared = await prepareTarget(
			test.target,
			fakes.args(test.construct ?? [], workspace?.path)
		);
		return await assertNodeCase(test, {
			prepared,
			fakes,
			clock,
			workspace: workspace?.path,
			result
		});
	} catch (error) {
		return result('invalid', `Cannot prepare target: ${String(error)}`);
	} finally {
		await workspace?.close();
	}
}

async function assertNodeCase(
	test: NodeCase,
	context: {
		prepared: PreparedTarget;
		fakes: ReturnType<typeof fakeDependencies>;
		clock: FakeClock;
		workspace?: string;
		result: (status: CaseResult['status'], detail?: string) => CaseResult;
	}
): Promise<CaseResult> {
	const { prepared, fakes, clock, workspace, result } = context;
	try {
		if (test.kind === 'cli') await executeCliCase(prepared.invoke, test);
		else if (test.kind === 'transition')
			await executeTransitionCase(prepared, test, { fakes, clock, workspace });
		else if (test.kind === 'flow-replay')
			await executeFlowReplayCase(prepared, test, { fakes, clock, workspace });
		else if (test.kind === 'failure')
			await executeFailureCase(prepared, test, { fakes, clock, workspace });
		else {
			const args = fakes.args(test.args, workspace);
			await assertCall(() => prepared.invoke(...args), test.expect);
		}
		fakes.check();
		return result('pass');
	} catch (error) {
		return result('fail', String(error));
	}
}

export async function runNodeWorker(): Promise<void> {
	const tests = (await Bun.stdin.json()) as NodeCase[];
	const results = [];
	for (const test of tests) results.push(await runNodeCase(test));
	process.stdout.write(JSON.stringify(results));
}
