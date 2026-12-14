import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
	approveFactoryPlan,
	readApprovedFactoryPlan
} from '../src/commands/development-tooling/factory-command/factoryPlanApproval';
import { computeApprovalHash } from '../src/commands/development-tooling/factory-command/factoryPlanCoverage';
import type { FactoryPlannedPart } from '../src/commands/development-tooling/factory-command/factoryPlan.types';

const tempDirs: string[] = [];
afterEach(() => {
	while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

function initGitRepo(): string {
	const dir = mkdtempSync(join(tmpdir(), 'plan-approval-'));
	tempDirs.push(dir);
	execFileSync('git', ['init', '-q'], { cwd: dir });
	execFileSync('git', ['config', 'user.email', 'test@harness.local'], { cwd: dir });
	execFileSync('git', ['config', 'user.name', 'Harness Test'], { cwd: dir });
	return dir;
}

function commitPlan(root: string, relDir: string, content: unknown): { commit: string; rawBytes: Buffer } {
	const fullDir = join(root, relDir);
	mkdirSync(fullDir, { recursive: true });
	const planPath = join(fullDir, 'plan.json');
	const text = typeof content === 'string' ? content : JSON.stringify(content, null, 2) + '\n';
	writeFileSync(planPath, text, 'utf8');
	execFileSync('git', ['add', '--', join(relDir, 'plan.json')], { cwd: root });
	execFileSync('git', ['commit', '-q', '--no-verify', '-m', 'chore: add test plan'], { cwd: root });
	const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
	return { commit, rawBytes: readFileSync(planPath) };
}

function validUiWiring() {
	return {
		version: 1,
		target: 'HubScheduledPage',
		kind: 'page',
		inventory: [{ kind: 'action', selector: 'button#pg-today', label: 'Today' }],
		bindings: [
			{
				kind: 'field',
				selector: 'section.cal-board',
				label: 'Scheduled',
				component: 'packages/reports/src/built/pages/HubScheduledPage.svelte',
				prop: 'scheduled',
				factory: 'ReadScheduled',
				step: 'read-scheduled',
				port: 'runs',
				apiRequest: 'GET /api/scheduled',
				module: 'output/built-factories/ReadScheduled/steps/read-scheduled/read-scheduled.ts',
				moduleSha256: null,
				definitionSha256: null
			}
		],
		components: [],
		states: [{ name: 'populated', when: 'Loaded', shows: 'Week grid' }],
		issues: []
	};
}

function validLegacyPart(): FactoryPlannedPart {
	return {
		stepId: 'read-one',
		name: 'ReadOne',
		unitId: 'u_read_one',
		unitKind: 'service',
		reuseMark: 'factory-specific',
		contract: {
			responsibility: 'Read items',
			inputs: ['id'],
			outputs: ['items'],
			errors: ['not-found']
		},
		dependsOn: [],
		designRowsCovered: ['row-1'],
		judgeRows: [],
		proof: 'unit test'
	};
}

describe('factoryPlanApproval canonical UI and legacy validation', () => {
	it('approves a >1 MB canonical UI plan, verifies exact committed bytes, and rejects any post-approval change', () => {
		const root = initGitRepo();
		const relDir = 'output/build-plans/ui/HubScheduledPage';
		const largeDesignCss = '/* pad */'.repeat(150_000); // > 1.3 MB
		const uiPlan = {
			schemaVersion: 1,
			name: 'HubScheduledPage',
			kind: 'page',
			parts: ['HubScheduledPage', 'ScheduledCalendar', 'PageHeading'],
			sections: [{ id: 'HubScheduledPage', path: 'packages/reports/src/built/pages/HubScheduledPage.svelte', content: largeDesignCss }],
			shared: [],
			uiWiring: validUiWiring()
		};
		const { commit, rawBytes } = commitPlan(root, relDir, uiPlan);
		expect(rawBytes.length).toBeGreaterThan(1_200_000);

		const expectedSha = createHash('sha256').update(rawBytes).digest('hex');
		const record = approveFactoryPlan('HubScheduledPage', { root, commit, outDir: relDir });
		expect(record.commit).toBe(commit);
		expect(record.sha256).toBe(expectedSha);
		expect(record.planHash).toBe(expectedSha);

		const readBack = readApprovedFactoryPlan('HubScheduledPage', root, relDir);
		expect(readBack.name).toBe('HubScheduledPage');

		// Modifying a single byte on disk must be refused on read/build.
		writeFileSync(join(root, relDir, 'plan.json'), Buffer.concat([rawBytes, Buffer.from(' ')]));
		expect(() => readApprovedFactoryPlan('HubScheduledPage', root, relDir)).toThrow(/changed-since-approval/);
	});

	it('preserves legacy factory plan approval and rejects modified legacy plans', () => {
		const root = initGitRepo();
		const relDir = 'output/build-plans/factories/DoorLock';
		const parts = [validLegacyPart()];
		const legacyPlan = {
			name: 'DoorLock',
			approvalHash: computeApprovalHash(parts),
			parts
		};
		const { commit, rawBytes } = commitPlan(root, relDir, legacyPlan);
		const record = approveFactoryPlan('DoorLock', { root, commit, outDir: relDir });
		expect(record.sha256).toBe(createHash('sha256').update(rawBytes).digest('hex'));
		expect(record.planHash).toBe(computeApprovalHash(parts));
		expect(record.planHash).not.toBe(record.sha256);

		const readBack = readApprovedFactoryPlan('DoorLock', root, relDir);
		expect(readBack.name).toBe('DoorLock');

		// Mutating the legacy plan on disk must be refused.
		writeFileSync(
			join(root, relDir, 'plan.json'),
			JSON.stringify({ ...legacyPlan, name: 'DoorLockMutated' }, null, 2) + '\n'
		);
		expect(() => readApprovedFactoryPlan('DoorLock', root, relDir)).toThrow(/changed-since-approval/);
	});

	it('fails closed on empty parts, bare string arrays, unrelated uiWiring, malformed UI schema, and mixed shapes', () => {
		const root = initGitRepo();
		const badCases: Array<[string, unknown, RegExp]> = [
			['empty-parts', { name: 'Bad1', parts: [] }, /malformed-plan/],
			['bare-string-array', { name: 'Bad2', parts: ['HubScheduledPage'] }, /malformed-plan/],
			['unrelated-uiWiring', { name: 'Bad3', parts: ['HubScheduledPage'], uiWiring: { bogus: true } }, /malformed-ui-plan/],
			[
				'malformed-uiWiring-schema',
				{
					schemaVersion: 1,
					name: 'Bad4',
					kind: 'page',
					parts: ['HubScheduledPage'],
					sections: [],
					shared: [],
					uiWiring: { version: 2, target: 'HubScheduledPage', inventory: [], bindings: [], states: [], issues: [] }
				},
				/malformed-ui-plan/
			],
			[
				'empty-ui-parts',
				{
					schemaVersion: 1,
					name: 'Bad5',
					kind: 'page',
					parts: [],
					sections: [],
					shared: [],
					uiWiring: validUiWiring()
				},
				/malformed-ui-plan/
			],
			[
				'mixed-factory-and-ui',
				{
					schemaVersion: 1,
					name: 'Bad6',
					kind: 'page',
					parts: [validLegacyPart()],
					sections: [],
					shared: [],
					uiWiring: validUiWiring()
				},
				/mixes factory-plan and UI-plan/
			]
		];

		for (const [slug, payload, pattern] of badCases) {
			const relDir = `output/build-plans/bad/${slug}`;
			const { commit } = commitPlan(root, relDir, payload);
			expect(() => approveFactoryPlan(slug, { root, commit, outDir: relDir }), slug).toThrow(pattern);
		}
	});
});
