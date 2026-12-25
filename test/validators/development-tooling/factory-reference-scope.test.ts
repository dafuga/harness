import {
	refCheckFailure,
	uiPageCheckErrors
} from '../../../src/commands/development-tooling/factory-command/factoryReferencePages';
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

test('a UI page build is gated only by findings on the pages it builds', () => {
	const finding = (code: string, page?: string) => ({
		code,
		severity: 'error' as const,
		page,
		message: `${code} on ${page ?? 'repo'}`
	});
	const errors = [
		finding('design-lists-unused-factory', 'home'),
		finding('page-uses-unlisted-factory', 'signin'),
		finding('design-lists-unused-factory', 'plans'),
		finding('missing-built-factory')
	];
	const pages = ['HomePage', 'SignInPage'];
	expect(uiPageCheckErrors(errors, pages, 'build-start').map((f) => f.message)).toEqual([
		'page-uses-unlisted-factory on signin'
	]);
	expect(uiPageCheckErrors(errors, pages, 'build-end').map((f) => f.message)).toEqual([
		'design-lists-unused-factory on home',
		'page-uses-unlisted-factory on signin'
	]);
});

test('only UI page builds narrow a failed reference check', () => {
	const bag = {
		valid: false,
		summary: 'repo-wide',
		errors: [
			{ code: 'design-lists-unused-factory', severity: 'error', page: 'plans', message: 'x' }
		]
	};
	const parts = ['HomePage'];
	expect(refCheckFailure(bag, { name: 'UIBuildFactory', bag: { parts } })).toBeUndefined();
	expect(refCheckFailure(bag, { name: 'FactoryBuildFactory', bag: { parts } })).toBe('repo-wide');
	expect(
		refCheckFailure({ valid: true }, { name: 'FactoryBuildFactory', bag: {} })
	).toBeUndefined();
});

test('only an explicit valid verdict passes', () => {
	const parts = ['HomePage'];
	for (const bag of [{}, { valid: 'true' }, { errors: [] }])
		for (const name of ['UIBuildFactory', 'FactoryBuildFactory'])
			expect(refCheckFailure(bag, { name, bag: { parts } })).toBe(
				'Factory reference check failed.'
			);
});
