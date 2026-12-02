// @harness-uid u_kw7hf3onif
import type { designResult } from './generateDesignPlan';
import { table } from './buildOutput';
export function formatDesignOnlyPlan(plan: ReturnType<typeof designResult>, localLinks = false) {
	const image = (file: string) =>
		'[View](' + (localLinks ? './' : plan.imageFolder + '/') + file + ')';
	return [
		'Main page components',
		table(
			['Part', 'What it does', 'Used by', 'Image'],
			plan.main.map((p) => [
				p.name.replace(/([a-z])([A-Z])/g, '$1 $2'),
				p.description,
				p.usedBy.join(', ') || '—',
				image(p.image)
			])
		),
		'',
		'Shared components',
		table(
			['Part', 'What it does', 'Used by', 'Decision', 'Design library match', 'Image'],
			plan.shared.map((p) => [
				p.name,
				p.description,
				p.usedBy.join(', '),
				p.decision,
				p.designMatch ?? '—',
				image(p.image)
			])
		),
		'',
		'Non-visual modules',
		table(
			['Module', 'What it does', 'Used by', 'Status'],
			plan.data.map((d) => [d.name, d.description, d.usedBy.join(', '), d.status])
		)
	].join('\n');
}
