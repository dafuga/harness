// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import type { wiring } from './uiWiringPlan';

type Binding = z.infer<typeof wiring>['bindings'][number];
type PagePlan = Pick<z.infer<typeof wiring>, 'bindings' | 'target' | 'kind'>;

function entry(b: Binding): string {
	return b.kind === 'route'
		? `${b.component} ${b.prop} -> route ${b.route ?? b.step}${b.factory !== 'route' ? ` -> ${b.factory}.${b.step}` : ''}`
		: `${b.component} ${b.prop} -> ${b.factory}.${b.step}`;
}

export function pageMappings(plan: PagePlan) {
	if (plan.kind === 'component' || !plan.bindings.length) return [];
	return [
		{
			page: plan.target,
			components: [...new Set(plan.bindings.map((b) => b.component))],
			actions: plan.bindings.filter((b) => b.kind === 'action').map(entry),
			fields: plan.bindings.filter((b) => b.kind === 'field').map(entry),
			routes: plan.bindings.filter((b) => b.kind === 'route').map(entry),
			factories: [
				...new Set(plan.bindings.filter((b) => b.factory !== 'route').map((b) => b.factory))
			],
			missingFactories: [
				...new Set(
					plan.bindings
						.filter((b) => b.factory !== 'route' && (!b.moduleSha256 || !b.definitionSha256))
						.map((b) => b.factory)
				)
			]
		}
	];
}
