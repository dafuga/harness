import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test, vi } from 'vitest';
import {
	mainStage,
	proposeDesignPlan,
	stageSession
} from '../../../src/commands/development-tooling/build-command/designPlanProposal';
import { planAdmissionWaitMs } from '../../../src/commands/development-tooling/build-command/planCallDeadline';
import type { DesignCall } from '../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall.types';
import { withTempDir } from '../../support/temporary';

const runner = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock(
	'../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall',
	() => ({ structuredDesignCall: runner.call })
);

/** HubMembersPage main-stage prompt shape from run-d4RRBC (data stage passed, main stalled in queue). */
const hubMembersMainPrompt = [
	'Step 2. Identify the main page-specific content sections using ONLY elements present in the inventory below.',
	'Approved primary design for HubMembersPage',
	'e40|-|main||||1208x640',
	'e41|e40|header||||1112x40',
	'e42|e41|h1|||Members of Harness|264x32',
	'e43|e41|button|||Invite someone|160x40',
	'e46|e40|section||||1112x280',
	JSON.stringify([
		{
			name: 'Project membership API client',
			repoPath: 'packages/hub/src/utils/projects-sessions/browserProjects.ts',
			status: 'exists'
		},
		{ name: 'Members roster store', repoPath: 'NEW', status: 'new' }
	])
].join('\n');

const hubMembersMainOutput = {
	sections: [
		{ name: 'Page title', description: 'Top-bar heading reading Members of Harness.' },
		{ name: 'Invite someone button', description: 'Top-bar button opening the invite dialog.' },
		{ name: 'People section', description: 'Main panel holding People heading and member rows.' }
	]
};

async function withPlanTimingEnv<T>(
	overrides: { deadlineMs: number; noticeMs: number },
	action: () => Promise<T>
) {
	const prevCall = process.env.HARNESS_PLAN_CALL_MS;
	const prevNotice = process.env.HARNESS_PLAN_WAIT_NOTICE_MS;
	process.env.HARNESS_PLAN_CALL_MS = String(overrides.deadlineMs);
	process.env.HARNESS_PLAN_WAIT_NOTICE_MS = String(overrides.noticeMs);
	try {
		return await action();
	} finally {
		if (prevCall === undefined) delete process.env.HARNESS_PLAN_CALL_MS;
		else process.env.HARNESS_PLAN_CALL_MS = prevCall;
		if (prevNotice === undefined) delete process.env.HARNESS_PLAN_WAIT_NOTICE_MS;
		else process.env.HARNESS_PLAN_WAIT_NOTICE_MS = prevNotice;
	}
}

test('plan main stage starts its deadline after resource admission instead of timing out while queued (run-d4RRBC)', () =>
	withTempDir('plan-main-admission-', async (root) => {
		runner.call.mockReset();
		const notices: string[] = [];
		const errSpy = vi.spyOn(console, 'error').mockImplementation((line: unknown) => {
			notices.push(String(line));
		});
		runner.call.mockImplementation(async (_cwd: string, req: DesignCall) => {
			await delay(140, undefined, { signal: req.signal });
			req.onAdmitted?.(140);
			await delay(20, undefined, { signal: req.signal });
			return { model: 'claude-haiku-5-5', costUsd: 0.015, data: hubMembersMainOutput };
		});
		try {
			const result = await withPlanTimingEnv({ deadlineMs: 80, noticeMs: 30 }, () =>
				proposeDesignPlan(
					stageSession({ name: 'HubMembersPage', cwd: root, budget: 2 }, root),
					{ stage: 'main', schema: mainStage, images: [], prompt: hubMembersMainPrompt },
					() => {}
				)
			);
			expect(result).toEqual(hubMembersMainOutput);
			expect(runner.call).toHaveBeenCalledTimes(1);
			const req = runner.call.mock.calls[0][1] as DesignCall;
			expect(req).toMatchObject({
				cli: 'claude',
				model: 'claude-haiku-5-5',
				effort: 'max',
				waitTimeoutMs: planAdmissionWaitMs
			});
			expect(typeof req.onAdmitted).toBe('function');
			expect(notices.some((line) => line.includes('waited over') && line.includes('main'))).toBe(
				true
			);
			const saved = JSON.parse(await readFile(join(root, 'step-main-1.json'), 'utf8')) as {
				measurement: { model: string; effort: string; queuedMinutes?: number };
			};
			expect(saved.measurement.model).toBe('claude-haiku-5-5');
			expect(saved.measurement.effort).toBe('max');
			expect(saved.measurement.queuedMinutes).toBeGreaterThan(0);
		} finally {
			errSpy.mockRestore();
		}
	}));

test('plan main stage still enforces the deadline after admission and fails after two post-admission timeouts', () =>
	withTempDir('plan-main-post-admit-timeout-', async (root) => {
		runner.call.mockReset();
		const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		runner.call.mockImplementation(async (_cwd: string, req: DesignCall) => {
			req.onAdmitted?.(5);
			await delay(200, undefined, { signal: req.signal });
			return { model: 'claude-haiku-5-5', costUsd: 0.015, data: hubMembersMainOutput };
		});
		try {
			await expect(
				withPlanTimingEnv({ deadlineMs: 60, noticeMs: 30 }, () =>
					proposeDesignPlan(
						stageSession({ name: 'HubMembersPage', cwd: root, budget: 2 }, root),
						{ stage: 'main', schema: mainStage, images: [], prompt: hubMembersMainPrompt },
						() => {}
					)
				)
			).rejects.toThrow(/Plan model call main gave no answer within .* of starting, twice/);
			expect(runner.call).toHaveBeenCalledTimes(2);
		} finally {
			errSpy.mockRestore();
		}
	}));
