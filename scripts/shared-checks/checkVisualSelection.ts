// @harness-uid u_sbz3zzk4fx
import type { ImpactReport } from '../../src/core/development-tooling/impactTypes';
import type { ScenarioManifest } from '../../src/core/development-tooling/unitTypes';

const uiPath =
	/(?:\.(?:svelte(?:\.[jt]s)?|[jt]sx|css|scss|html)$|\/(?:components|routes|styles|ui)\/)/;

export function needsVisualScope(
	impact: Pick<ImpactReport, 'changed'>,
	scenarios: ScenarioManifest[]
): boolean {
	return (
		!impact.changed.some(
			({ path, classification }) =>
				classification !== 'ignored' &&
				(uiPath.test(path) || path.startsWith('specification/scenarios/visual-'))
		) && scenarios.some(isShellCapture)
	);
}

export function scopeVisualChecks(
	scenarios: ScenarioManifest[],
	tests: Set<string>,
	known: Pick<ImpactReport, 'scenarios' | 'tests'>
): ScenarioManifest[] {
	const affected = new Set(known.scenarios.affected);
	const retained = scenarios.filter(
		(scenario) => !isShellCapture(scenario) || affected.has(scenario.id)
	);
	const explicitTests = new Set(known.tests.selected);
	for (const scenario of retained) {
		for (const test of scenario.tests) explicitTests.add(testFile(test));
	}
	for (const scenario of scenarios) {
		if (retained.includes(scenario)) continue;
		for (const test of scenario.tests) {
			const file = testFile(test);
			if (!explicitTests.has(file)) tests.delete(file);
		}
	}
	return retained;
}

function isShellCapture(scenario: ScenarioManifest): boolean {
	return (
		scenario.kind === 'ui' &&
		scenario.id.startsWith('visual-') &&
		scenario.evidence.length > 0 &&
		scenario.evidence.every((item) => item.kind === 'screenshot' && item.build === 'shell-fixture')
	);
}

function testFile({ cwd, target }: ScenarioManifest['tests'][number]): string {
	const path = target.split(/\s+/).at(-1) ?? target;
	return [cwd === '.' ? undefined : cwd, path].filter(Boolean).join('/');
}
