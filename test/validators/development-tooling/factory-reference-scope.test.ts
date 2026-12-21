import { expect, test } from 'vitest';
import type {
	FactoryRefFinding,
	FactoryReferenceCheckResult
} from '../../../src/commands/development-tooling/factory-command/factoryReferenceCli';
import { scopeFactoryReferenceCheck } from '../../../src/commands/development-tooling/factory-command/factoryReferenceScope';

const finding = (code: string, factory: string): FactoryRefFinding => ({
	code,
	severity: 'error',
	factory,
	message: `${factory} ${code}`
});

function result(errors: FactoryRefFinding[]): FactoryReferenceCheckResult {
	return {
		valid: errors.length === 0,
		phase: 'plan',
		checkedSources: ['hubContracts.json'],
		checkedPages: [],
		checkedFactories: [],
		errors,
		warnings: [],
		findings: errors,
		summary: 'whole repo'
	};
}

const repoWide = [
	finding('design-lists-unused-factory', 'TasksFactory'),
	finding('wrong-side-placement', 'HomeFactory'),
	finding('missing-built-factory', 'OtherFactory')
];

test('findings about other factories do not block planning or building this factory', () => {
	for (const phase of ['plan', 'build-start', 'build-end'] as const) {
		const scoped = scopeFactoryReferenceCheck(result(repoWide), 'NewFactory', phase);
		expect(scoped.valid, phase).toBe(true);
		expect(scoped.errors).toEqual([]);
		expect(scoped.summary).toContain('3 finding(s) elsewhere');
	}
});

test('a factory is not refused for being unbuilt before its own build has run', () => {
	const own = [finding('missing-built-factory', 'NewFactory')];
	expect(scopeFactoryReferenceCheck(result(own), 'NewFactory', 'plan').valid).toBe(true);
	expect(scopeFactoryReferenceCheck(result(own), 'NewFactory', 'build-start').valid).toBe(true);
	const end = scopeFactoryReferenceCheck(result(own), 'NewFactory', 'build-end');
	expect(end.valid).toBe(false);
	expect(end.summary).toContain('NewFactory missing-built-factory');
});

test('findings about this factory still stop the run', () => {
	const own = [...repoWide, finding('wrong-side-placement', 'NewFactory')];
	const scoped = scopeFactoryReferenceCheck(result(own), 'NewFactory', 'plan');
	expect(scoped.valid).toBe(false);
	expect(scoped.errors.map((f) => f.code)).toEqual(['wrong-side-placement']);
	expect(scoped.summary).toContain('NewFactory wrong-side-placement');
	expect(scoped.summary).not.toContain('TasksFactory');
});
