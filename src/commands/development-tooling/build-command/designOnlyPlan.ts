// @harness-uid u_kw7hf3onif
import type { generateDesignPlan } from './generateDesignPlan';
import { table } from './buildOutput';
export function formatDesignOnlyPlan(plan: Awaited<ReturnType<typeof generateDesignPlan>>) {
	const base = plan.imageFolder;
	const image = (file: string) => '[View](' + base + '/' + file + ')';
	const { steps, costUsd } = plan.generation;
	return [
		plan.name + ' — approved design plan',
		base,
		'',
		table(
			['Step', 'Model', 'Minutes', 'USD'],
			steps.map((s) => [
				s.stage,
				s.model + ' (' + s.effort + ')',
				s.minutes.toFixed(2),
				s.costUsd.toFixed(6)
			]),
			[16, 37, 8, 10]
		),
		'Planning cost $' + costUsd.toFixed(6),
		'',
		'Main page components',
		table(
			['Part', 'What it does', 'Used by', 'Image'],
			plan.main.map((p) => [p.name, p.description, p.usedBy.join(', ') || '—', image(p.image)]),
			[30, 54, 30, 140]
		),
		'',
		'Shared components',
		table(
			['Part', 'What it does', 'Used by', 'Design library match', 'Image'],
			plan.shared.map((p) => [
				p.name,
				p.description,
				p.usedBy.join(', '),
				p.designMatch ?? 'Proposed design',
				image(p.image)
			]),
			[30, 48, 34, 28, 140]
		),
		'',
		'Non-visual modules',
		table(
			['Module', 'What it does', 'Used by', 'Status'],
			plan.data.map((d) => [d.name, d.description, d.usedBy.join(', '), d.status]),
			[30, 55, 32, 20]
		)
	].join('\n');
}
