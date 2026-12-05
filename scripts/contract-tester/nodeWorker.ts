// @harness-uid u_oqv5hzjrxw
import { assertCall, callable } from './callable';
import type { CaseResult, NodeCase } from './caseSchema.types';
import { executeCliCase } from './executeCliCase';
import { fakeDependencies } from './fakeDependencies';
import { makeWorkspace } from './workspaceFixture';

export async function runNodeCase(test: NodeCase): Promise<CaseResult> {
	const start = performance.now();
	const result = (status: CaseResult['status'], detail?: string): CaseResult => ({
		id: test.id,
		kind: test.kind,
		status,
		detail,
		ms: performance.now() - start
	});
	let workspace: Awaited<ReturnType<typeof makeWorkspace>>;
	try {
		workspace = await makeWorkspace(test);
		const fakes = fakeDependencies(test);
		const invoke = await callable(test.target, fakes.args(test.construct ?? [], workspace?.path));
		return await assertNodeCase(test, { invoke, fakes, workspace: workspace?.path, result });
	} catch (error) {
		return result('invalid', `Cannot prepare target: ${String(error)}`);
	} finally {
		await workspace?.close();
	}
}

async function assertNodeCase(
	test: NodeCase,
	context: {
		invoke: Awaited<ReturnType<typeof callable>>;
		fakes: ReturnType<typeof fakeDependencies>;
		workspace?: string;
		result: (status: CaseResult['status'], detail?: string) => CaseResult;
	}
): Promise<CaseResult> {
	const { invoke, fakes, workspace, result } = context;
	try {
		if (test.kind === 'cli') await executeCliCase(invoke, test);
		else {
			const args = fakes.args(test.args, workspace);
			await assertCall(() => invoke(...args), test.expect);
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
