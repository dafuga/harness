import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { validateFactorySpec, type FactorySpec } from '../packages/factory-runtime/src';
import type { FactoryPlanReceipt } from '../src/commands/development-tooling/factory-command/factoryPlan.types';
import type { ApprovalRecord } from './factory-four-tool-audit.types';

const ROOT = process.cwd();
const FACTORIES = ['DesignFactory', 'BuildFactory', 'TestFactory'] as const;

function readJson<T>(relPath: string): T {
	return JSON.parse(readFileSync(join(ROOT, relPath), 'utf8')) as T;
}

function sha256(relPath: string): string {
	return createHash('sha256')
		.update(readFileSync(join(ROOT, relPath)))
		.digest('hex');
}

test.each(FACTORIES)(
	'%s has a valid spec, 1:1 plan parts, and built step files with judge rows',
	(name) => {
		const specPath = `designs/factories/${name}/factory.json`;
		const planPath = `output/build-plans/factories/${name}/plan.json`;
		const checked = validateFactorySpec(readJson<FactorySpec>(specPath));
		expect(checked.valid, checked.errors.join('; ')).toBe(true);
		const spec = checked.spec!;
		const plan = readJson<FactoryPlanReceipt>(planPath);

		const specSteps = spec.steps.map((s) => s.id).sort();
		const planSteps = plan.parts.map((p) => p.stepId).sort();
		expect(planSteps).toEqual(specSteps);

		for (const part of plan.parts) {
			expect(part.judgeRows.length, part.stepId).toBeGreaterThan(0);
			const stepDir = `output/built-factories/${name}/steps/${part.stepId}`;
			for (const file of [`${part.stepId}.ts`, 'samples.json', 'judge-rows.json']) {
				expect(existsSync(join(ROOT, stepDir, file)), `${stepDir}/${file}`).toBe(true);
			}
		}
	}
);

test.each(['DesignFactory', 'BuildFactory'] as const)(
	'%s design and plan approved.json hashes match the committed files',
	(name) => {
		const designApproval = readJson<ApprovalRecord>(`designs/factories/${name}/approved.json`);
		expect(sha256(designApproval.path)).toBe(designApproval.sha256);

		const planApproval = readJson<ApprovalRecord>(
			`output/build-plans/factories/${name}/approved.json`
		);
		expect(sha256(planApproval.path)).toBe(planApproval.sha256);
	}
);

test('TestFactory plan approved.json hash matches committed plan.json', () => {
	const planApproval = readJson<ApprovalRecord>(
		'output/build-plans/factories/TestFactory/approved.json'
	);
	expect(sha256(planApproval.path)).toBe(planApproval.sha256);
});

test('CLI command factories stay valid and distinct from the built UI/feature factories', () => {
	const factoryPlan = validateFactorySpec(
		readJson<FactorySpec>('designs/factories/FactoryPlanFactory/factory.json')
	);
	const factoryBuild = validateFactorySpec(
		readJson<FactorySpec>('designs/factories/FactoryBuildFactory/factory.json')
	);
	expect(factoryPlan.valid, factoryPlan.errors.join('; ')).toBe(true);
	expect(factoryBuild.valid, factoryBuild.errors.join('; ')).toBe(true);
	expect(factoryPlan.spec!.steps.map((s) => s.id)).toEqual([
		'check-factory-references',
		'read-approved-design',
		'synthesize-parts',
		'write-contracts-judge-rows',
		'reconcile-registry-check-coverage',
		'emit-plan-review-sheets',
		'commit-request-approval'
	]);
	expect(factoryBuild.spec!.steps.map((s) => s.id)).toEqual([
		'check-factory-references-start',
		'check-approvals',
		'prepare-waves',
		'build-and-judge',
		'check-factory-references-before-land',
		'record-and-review'
	]);

	const buildFactory = readJson<FactorySpec>('designs/factories/BuildFactory/factory.json');
	expect(buildFactory.steps).toHaveLength(19);
});

test('DesignFactory approve flow covers record-approval and package.json ships DesignFactory and TestFactory', () => {
	const designFactory = readJson<FactorySpec>('designs/factories/DesignFactory/factory.json');
	const approveFlow = designFactory.flows.find((f) => f.name === 'approve');
	expect(approveFlow?.steps).toEqual(['read-brief', 'record-approval', 'write-receipt']);

	const pkg = readJson<{ files: string[] }>('package.json');
	for (const name of ['DesignFactory', 'TestFactory']) {
		expect(pkg.files).toContain(`designs/factories/${name}/factory.json`);
		expect(pkg.files).toContain(`output/built-factories/${name}/steps`);
	}
});
