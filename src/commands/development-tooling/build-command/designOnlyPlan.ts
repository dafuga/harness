// @harness-uid u_kw7hf3onif
import type { designResult } from './generateDesignPlan';
import { table } from './buildOutput';
import type { ChangePlan } from './planChange.types';
import type { PlannedLayout } from './layoutParts.types';
import type { SizeVariant, StyleVariant } from './settleSharedParts.types';
import type { PlanSizes } from './designSizePictures.types';
import { sizeTables } from './designSizeTable';

const withSizeVariants = (
	description: string,
	sizeVariants?: SizeVariant[],
	styleVariants?: StyleVariant[]
) => {
	const parts = [description];
	if (sizeVariants?.length)
		parts.push(
			`(Size variant${sizeVariants.length > 1 ? 's' : ''}: ${sizeVariants.map((v) => v.size).join(', ')})`
		);
	if (styleVariants?.length)
		parts.push(
			`(Style variant${styleVariants.length > 1 ? 's' : ''}: ${styleVariants.map((v) => (v.label ? `${v.label} [${v.style}]` : v.style)).join(', ')})`
		);
	return parts.join(' ');
};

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
function layoutTable(
	layouts: Pick<
		PlannedLayout,
		'name' | 'id' | 'description' | 'usedBy' | 'decision' | 'designMatch' | 'image'
	>[],
	image: (file: string) => string
) {
	if (!layouts.length) return [];
	return [
		'Layout components',
		table(
			['Part', 'ID', 'What it does', 'Used by', 'Decision', 'Existing match', 'Image'],
			layouts.map((l) => [
				l.name,
				l.id,
				l.description,
				l.usedBy.join(', '),
				l.decision,
				l.designMatch ?? '—',
				image(l.image)
			])
		),
		''
	];
}
function modulesTable(
	data: { name: string; description: string; usedBy: string[]; repoPath?: string; status: string }[]
) {
	const hasPath = data.some((d) => Boolean(d.repoPath));
	if (!hasPath) {
		return table(
			['Module', 'What it does', 'Used by', 'Status'],
			data.map((d) => [d.name, d.description, d.usedBy.join(', '), d.status])
		);
	}
	return table(
		['Module', 'What it does', 'Used by', 'Repo path', 'Status'],
		data.map((d) => [d.name, d.description, d.usedBy.join(', '), d.repoPath ?? 'NEW', d.status])
	);
}
export function formatDesignOnlyPlan(
	plan: ReturnType<typeof designResult> & {
		layout?: Pick<
			PlannedLayout,
			'name' | 'id' | 'description' | 'usedBy' | 'decision' | 'designMatch' | 'image'
		>[];
		data: {
			name: string;
			description: string;
			usedBy: string[];
			repoPath?: string;
			status: string;
		}[];
		change?: ChangePlan;
		sizes?: PlanSizes;
	},
	localLinks = false
) {
	const image = (file: string) =>
		'[View](' + (localLinks ? './' : plan.imageFolder + '/') + file + ')';
	return [
		...layoutTable(plan.layout ?? [], image),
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
				withSizeVariants(p.description, p.sizeVariants, p.styleVariants),
				p.usedBy.join(', '),
				p.decision,
				p.designMatch ?? '—',
				image(p.image)
			])
		),
		'',
		'Non-visual modules',
		modulesTable(plan.data),
		...(plan.change ? changeTables(plan.change) : []),
		...sizeTables(plan.sizes, image)
	].join('\n');
}
