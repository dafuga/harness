// @harness-uid u_kw7hf3onif
import type { planBuild } from './planBuild';
import type { approvedBuildDesign } from './approvedBuildDesign';

type Plan = Awaited<ReturnType<typeof planBuild>> & {
	generation?: {
		model: string;
		effort: string;
		minutes: number;
		costUsd: number;
		steps?: {
			stage: string;
			attempt: number;
			model: string;
			effort: string;
			minutes: number;
			costUsd: number;
		}[];
	};
};
type Part = Plan['modules'][number];
type Approved = NonNullable<Awaited<ReturnType<typeof approvedBuildDesign>>>;

function display(title: string, kind = '') {
	const words = title
		.replace(/^Hub(?=[A-Z])|^hub(?=[A-Z])/, '')
		.replace(/([a-z\d])([A-Z])/g, '$1 $2')
		.replace(/[-_]/g, ' ')
		.trim()
		.toLowerCase();
	let suffix = '';
	if (kind === 'types' && !words.endsWith('types')) suffix = ' types';
	if (kind === 'function' && !/helpers?|logic$/.test(words)) suffix = ' logic';
	return words.slice(0, 1).toUpperCase() + words.slice(1) + suffix;
}

function partName(part: Part) {
	return display(part.title, part.source?.endsWith('.types.ts') ? 'types' : part.kind);
}

function estimate(amounts: number[]) {
	return amounts[0] === amounts[1] ? '$' + amounts[0] : '$' + amounts.join('–$');
}

function role(part: Part) {
	if (part.ownership === 'page-specific') return 'page-specific';
	if (part.ownership === 'shared') return 'shared';
	if (part.kind === 'function' || part.kind === 'helper') return 'helper';
	if (part.kind === 'style') return 'style';
	if (['model', 'type', 'module', 'service', 'store'].includes(part.kind)) return 'data';
	return part.kind === 'component' || part.kind === 'page' ? 'page part' : part.kind;
}

function users(parts: Part[], plan: Plan) {
	const names = new Set<string>();
	for (const part of parts) {
		for (const caller of part.callers) {
			if (part.visualCallers.length && !part.visualCallers.includes(caller.id)) continue;
			const row = plan.modules.find((candidate) => candidate.id === caller.id);
			if (row) names.add(partName(row));
		}
	}
	const first = [...names].slice(0, 5).join(', ');
	return names.size > 5 ? first + ', +' + (names.size - 5) + ' more' : first || 'Target page';
}

function wrap(cell: string, width: number) {
	const lines = [''];
	for (const word of cell.split(/\s+/)) {
		const last = lines.length - 1;
		if (lines[last] && lines[last].length + word.length + 1 > width) lines.push(word);
		else lines[last] += (lines[last] ? ' ' : '') + word;
	}
	return lines;
}

export function table(headers: string[], rows: string[][], limits: number[]) {
	const widths = headers.map((label, i) =>
		Math.min(limits[i], Math.max(label.length, ...rows.map((row) => row[i].length)))
	);
	const line = (row: string[]) =>
		row
			.map((cell, i) => cell.padEnd(widths[i]))
			.join(' | ')
			.trimEnd();
	return [
		line(headers),
		widths.map((w) => '-'.repeat(w)).join('-+-'),
		...rows.flatMap((row) => {
			const cells = row.map((cell, i) => wrap(cell, widths[i]));
			return Array.from({ length: Math.max(...cells.map((col) => col.length)) }, (_, i) =>
				line(cells.map((col) => col[i] ?? ''))
			);
		})
	].join('\n');
}

export function formatBuildPlan(plan: Plan, design?: Approved) {
	const visible = plan.modules.filter(
		(part) => part.visible && ['component', 'page'].includes(part.kind)
	);
	const data = nonVisualTable(plan);
	if (!visible.length)
		return (
			partName(plan.modules[0]) +
			'. A visual plan needs a target artboard and verified component crops. Use --json to inspect the module map.\n\n' +
			data
		);
	const view = { ...plan, modules: visible };
	const build = visible
		.filter((part) => part.builder)
		.sort((a, b) => Number(a.ownership === 'shared') - Number(b.ownership === 'shared'));
	const reuse = visible.filter((part) => !part.builder);
	const { built, kept, shared, images } = planRows(view, build, reuse);
	const { summary, designSummary, planned } = planSummary(plan, build, reuse, design);
	return [
		summary,
		...generationReceipt(plan),
		plan.responsibility ?? '',
		...designSummary,
		'',
		'Will build',
		table(['Part', 'Kind', 'What changes', 'Used by', 'Image'], built, [20, 13, 37, 28, 12]),
		'',
		planned ? 'Reused components' : 'Reused unchanged',
		table(['Part', 'Kind', 'Used by', 'Image'], kept, [27, 16, 54, 12]),
		'',
		'Shared components',
		...(shared.length
			? [table(['Part', 'Status', 'Used by', 'Image'], shared, [25, 20, 47, 12])]
			: ['None identified in the available contracts.']),
		'',
		...(plan.openedFrom ? ['Opened from: ' + plan.openedFrom + '.'] : []),
		...(reuse.some((p) => p.fromPlan)
			? ['The shared parts marked “planned reuse” depend on the detail plan being implemented.']
			: []),
		...images,
		'',
		'Daniel, approve this scope or name a change. After approval, Sonnet prepares the contracts and Haiku implements the agreed changes.',
		'',
		data
	].join('\n');
}

function planRows(plan: Plan, build: Part[], reuse: Part[]) {
	const files = [...new Set(plan.modules.flatMap((p) => (p.image ? [p.image] : [])))];
	const picture = (p: Part) =>
		p.image ? '[View][P' + (1 + files.indexOf(p.image)) + ']' : 'Pending';
	const built = build.map((p) => [partName(p), role(p), p.change, users([p], plan), picture(p)]);
	const kept = reuse.map((p) => [
		partName(p),
		p.fromPlan ? 'shared / planned' : role(p),
		users([p], plan),
		picture(p)
	]);
	const images = plan.imageFolder
		? [
				'',
				'Pictures: ' + plan.imageFolder,
				'Every picture is a crop of ' + plan.artboard?.split('/').at(-1) + '.',
				...files.map((file, i) => '[P' + (i + 1) + ']: ' + plan.imageBase + '/' + file)
			]
		: [];
	const shared = plan.modules
		.filter((part) => part.ownership === 'shared')
		.map((part) => [partName(part), sharedStatus(part), users([part], plan), picture(part)]);
	return { built, kept, shared, images };
}

function sharedStatus(part: Part) {
	if (part.fromPlan) return 'planned reuse';
	if (part.status === 'new') return 'new';
	return part.builder ? 'existing / adapt' : 'existing / reuse';
}

function nonVisualTable(plan: Plan) {
	const rows = plan.dataModules.map((m) => [
		m.name.includes(' ') ? m.name : display(m.name),
		m.description,
		m.usedBy.map((name) => (name.includes(' ') ? name : display(name))).join(', '),
		m.status
	]);
	return (
		'Non-visual modules\n' +
		(rows.length
			? table(['Module', 'What it does', 'Used by', 'Status'], rows, [24, 45, 43, 8])
			: 'No page data dependencies found in the available contracts.')
	);
}

function planSummary(plan: Plan, build: Part[], reuse: Part[], design: Approved | undefined) {
	const cost =
		plan.approvedInput && plan.kind === 'page'
			? 'about $' +
				(build.length * (0.122 + 0.032 + 0.0045)).toFixed(2) +
				' before overhead and retries'
			: estimate(plan.estimatedUsd);

	const planned = reuse.filter((part) => part.fromPlan).length;
	const reuseSummary = planned
		? `reuse ${reuse.length - planned} existing parts and ${planned} parts proposed in the detail plan`
		: `reuse ${reuse.length} unchanged`;
	const summary = `${partName(plan.modules[0])}: Haiku would implement ${build.length} visible parts and ${reuseSummary}. Estimated build: ${cost}.`;
	const designSummary = design
		? [
				'Design review: ' +
					design.design.artboards.length +
					(design.design.artboards.length === 1 ? ' approved artboard' : ' approved artboards') +
					' reused. Design spend $0.'
			]
		: [];
	return { summary, designSummary, planned };
}

function generationReceipt(plan: Plan) {
	if (!('generation' in plan) || !plan.generation) return [];
	const g = plan.generation;
	return [
		...(g.steps ?? []).map(
			(s) =>
				`Step ${s.stage} (attempt ${s.attempt}) | ${s.model} (${s.effort}) | ${s.minutes.toFixed(2)} minutes | $${s.costUsd.toFixed(6)}`
		),
		`Generated by ${g.model} (${g.effort}), ${g.minutes.toFixed(2)} model minutes, $${g.costUsd.toFixed(6)}. Source ${plan.sourceRevision.slice(0, 12)}.`
	];
}
