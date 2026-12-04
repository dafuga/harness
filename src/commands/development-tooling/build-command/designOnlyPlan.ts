// @harness-uid u_kw7hf3onif
import type { designResult } from './generateDesignPlan';
import { table } from './buildOutput';
import type { ChangePlan } from './planChange.types';

const fileName = (path: string) =>
	path
		.split('/')
		.at(-1)!
		.replace(/\.[^.]+$/, '');
/** The decisions of a change plan: one row for every part, then each shared unit that changes with its users. */
function changeTables({ rows }: ChangePlan) {
	const adapted = rows.filter((r) => r.action === 'adapt' && r.shared);
	return [
		'',
		'Changes',
		table(
			['Part', 'Decision', 'Unit', 'Source', 'Why'],
			rows.map((r) => [
				r.part,
				r.action,
				r.unit ?? (r.variantOf ? 'variant of ' + r.variantOf : '—'),
				r.source ?? '—',
				r.reason
			])
		),
		'',
		'Shared unit changes',
		table(
			['Unit', 'Compatible change', 'Users and their tests'],
			adapted.map((r) => [
				r.unit!,
				r.compatibility!.form + ': ' + r.compatibility!.statement,
				r
					.users!.map((u) => fileName(u.source) + ' (' + (u.tests.join(', ') || 'no tests') + ')')
					.join(', ')
			])
		)
	];
}
export function formatDesignOnlyPlan(
	plan: ReturnType<typeof designResult> & { change?: ChangePlan },
	localLinks = false
) {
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
		),
		...(plan.change ? changeTables(plan.change) : [])
	].join('\n');
}
