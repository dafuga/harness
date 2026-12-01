import { expect } from '../verificationExpect';
import { join } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { ModuleTaskRunnerAdapter } from '../../src/adapters/agents-providers/ModuleTaskRunnerAdapter';
import { ModuleTaskService } from '../../src/services/agents-providers/ModuleTaskService';
import { ModuleTaskWorkerService } from '../../src/services/agents-providers/ModuleTaskWorkerService';
import { moduleTaskFixture } from './moduleTaskFixture';
import { taskEvents } from '../../src/services/agents-providers/module-task-analytics-service/taskEvents';
import { taskRunRecords } from '../../src/services/agents-providers/module-task-analytics-service/taskRunRecords';
import { observedTaskOperation } from './taskProfiles';

export async function assertDeclaredTaskCheck(outcome: 'repaired' | 'exhausted' | 'fresh-haiku') {
	const f = await moduleTaskFixture();
	try {
		const service = new ModuleTaskService(f.root);
		await f.feature();
		const check = {
			argv: [
				process.execPath,
				'--input-type=module',
				'--eval',
				"const file = (await import('node:fs')).readFileSync('src/orders.ts', 'utf8'); if (!file.includes('orders = 3')) { console.error('Expected order count 3'); process.exit(1); }"
			]
		};
		const fresh = outcome === 'fresh-haiku';
		const repaired = outcome !== 'exhausted';
		const model = fresh ? 'claude-haiku-5-5' : 'gpt-6-luna';
		const definition = JSON.parse(await readFile(await f.input({ check, model }), 'utf8'));
		await service.add(definition);
		const { runner, calls, sessionId } = checkedTaskRunner(repaired, fresh);
		expect(await new ModuleTaskWorkerService(f.root, runner).once('owner')).toMatchObject({
			status: 'blocked'
		});
		expect(calls).toHaveLength(0);
		const worker = new ModuleTaskWorkerService(f.root, runner, undefined, {
			allowTaskChecks: true,
			freshHaikuCheckRepair: fresh
		});
		const result = await observedTaskOperation(
			'service.agents-providers-module-task-worker',
			'declared-check-with-synthetic-provider',
			() => worker.once('owner')
		);
		const shown = (await service.show('orders-validation')).task;
		expect(result.status).toBe(repaired ? 'review' : 'failed');
		expect(shown.result?.checkRounds).toMatchObject(
			repaired
				? [
						{ status: 'failed', exitCode: 1 },
						{ status: 'passed', exitCode: 0 }
					]
				: Array.from({ length: 4 }, () => ({ status: 'failed', exitCode: 1 }))
		);
		expect(shown.result?.executions).toHaveLength(repaired ? 2 : 4);
		assertRepairAnalytics(shown, f.root, repaired);
		expect(shown.result?.checkpointCommit).toMatch(/^[a-f0-9]{40}$/);
		assertRepairCalls(calls, {
			fresh,
			model,
			sessionId,
			responsibility: definition.wantedContract.responsibility
		});
	} finally {
		await f.dispose();
	}
}

function assertRepairAnalytics(
	task: Awaited<ReturnType<ModuleTaskService['show']>>['task'],
	root: string,
	repaired: boolean
) {
	const events = taskEvents([task], root);
	expect(taskRunRecords(events, events)).toMatchObject([
		{ attempt: 1, escalations: 0, outcome: repaired ? 'pending_review' : 'failed' }
	]);
}

function assertRepairCalls(
	calls: { command: string[]; prompt: string; cwd: string }[],
	{
		fresh,
		model,
		sessionId,
		responsibility
	}: { fresh: boolean; model: string; sessionId: string; responsibility: string }
) {
	expect(calls[0].command).not.toContain('resume');
	for (const call of calls.slice(1)) {
		if (fresh) {
			expect(call.command).not.toContain('--resume');
			expect(call.command).toContain(model);
			expect(call.prompt).toContain(responsibility);
		} else {
			expect(call.command).toContain('resume');
			expect(call.command).toContain(sessionId);
		}
		expect(call.prompt).toContain('Expected order count 3');
		expect(call.cwd).toBe(calls[0].cwd);
	}
}

function checkedTaskRunner(repair: boolean, fresh: boolean) {
	const sessionId = '4de9edbc-d14a-4e0a-84aa-e95d62c17895';
	const calls: { command: string[]; prompt: string; cwd: string }[] = [];
	const runner = new ModuleTaskRunnerAdapter(async (command, { prompt, cwd }) => {
		calls.push({ command, prompt, cwd });
		const orders = repair && calls.length > 1 ? 3 : 2;
		await writeFile(join(cwd, 'src/orders.ts'), `export const orders = ${orders};\n`);
		return {
			code: 0,
			stdout: (fresh
				? [
						{ type: 'system', subtype: 'init', model: 'claude-haiku-5-5' },
						{ type: 'result', subtype: 'success', result: 'Repaired source' }
					]
				: [
						{ type: 'thread.started', thread_id: sessionId },
						{ type: 'turn.completed', model: 'gpt-6-luna' }
					]
			)
				.map((event) => JSON.stringify(event))
				.join('\n')
		};
	});
	return { runner, calls, sessionId };
}
