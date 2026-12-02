// @harness-uid u_kw7hf3onif
import type { planBuild } from './planBuild';
import type { approvedBuildDesign } from './approvedBuildDesign';

type Plan = Awaited<ReturnType<typeof planBuild>>;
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
			const row = plan.modules.find((candidate) => candidate.id === caller.id);
			names.add(row ? partName(row) : display(caller.title, caller.kind));
		}
		if (part.externalCaller) names.add(part.externalCaller.title);
	}
	const first = [...names].slice(0, 5).join(', ');
	return names.size > 5 ? first + ', +' + (names.size - 5) + ' more' : first || 'Entry point';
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

function table(headers: string[], rows: string[][], limits: number[]) {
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

function costs(plan: Plan, count: number) {
	const money = (perModule: number) => '~$' + (perModule * count).toFixed(2);
	const rows = [
		['Planning', 'Script', '$0 (actual)'],
		[
			'Design',
			plan.approvedInput ? 'Approved artboards' : 'Design router',
			plan.approvedInput ? '$0' : 'Depends on design tier'
		],
		['Contracts', 'Sonnet + Opus review', money(0.122)],
		['Examples', 'Haiku + row-level Sonnet', money(0.032)],
		['Implementation', 'Haiku', money(0.0045)],
		['Contract tests', 'Shared tester', '$0 in model calls']
	];
	return table(['Stage', 'Model', 'Estimate'], rows, [17, 27, 25]);
}

export function formatBuildPlan(plan: Plan, design?: Approved) {
	const build = plan.modules.filter((part) => part.builder);
	const reuse = plan.modules.filter((part) => !part.builder);
	const atoms = reuse.filter((part) => /\/atoms\/(?:Html|Svg)/i.test(part.source ?? ''));
	const { built, kept, shared, images } = planRows(plan, build, reuse, atoms);
	const cost =
		plan.approvedInput && plan.kind === 'page'
			? 'about $' +
				(build.length * (0.122 + 0.032 + 0.0045)).toFixed(2) +
				' before overhead and retries'
			: estimate(plan.estimatedUsd);
	const summary = `${partName(plan.modules[0])}: Haiku would implement ${build.length} parts and reuse ${reuse.length} unchanged. Estimated build: ${cost}.`;
	const designSummary = design
		? [
				'Design review: ' +
					design.design.artboards.length +
					' approved artboards reused. Design spend $0.'
			]
		: [];
	return [
		summary,
		plan.responsibility ?? '',
		...designSummary,
		'',
		'Will build',
		table(['Part', 'Kind', 'What changes', 'Used by', 'Image'], built, [20, 13, 37, 28, 12]),
		'',
		'Reused unchanged',
		table(['Part', 'Kind', 'Used by', 'Image'], kept, [27, 16, 54, 12]),
		'',
		'Shared components',
		...(shared.length
			? [table(['Part', 'Status', 'Used by', 'Image'], shared, [25, 20, 47, 12])]
			: ['None identified in the available contracts.']),
		'',
		...(atoms.length
			? [
					'Shared HTML/SVG elements: ' +
						atoms.map((part) => part.title.replace(/^(Html|Svg)/, '')).join(', '),
					''
				]
			: []),
		'Cost',
		costs(plan, build.length),
		...images,
		'',
		'Daniel, approve this scope or name a change. After approval, Sonnet prepares the contracts and Haiku implements the agreed changes.'
	].join('\n');
}

function planRows(plan: Plan, build: Part[], reuse: Part[], atoms: Part[]) {
	const files = [...new Set(plan.modules.flatMap((p) => (p.image ? [p.image] : [])))];
	const picture = (p: Part) =>
		p.image ? '[View][P' + (1 + files.indexOf(p.image)) + ']' : 'Pending';
	const built = build.map((p) => [partName(p), role(p), p.change, users([p], plan), picture(p)]);
	const kept = reuse
		.filter((p) => !atoms.includes(p))
		.map((p) => [partName(p), role(p), users([p], plan), picture(p)]);
	if (atoms.length)
		kept.push([
			atoms.length + ' HTML/SVG elements',
			'building blocks',
			users(atoms, plan),
			picture(atoms[0])
		]);
	const images = plan.imageFolder
		? [
				'',
				'Pictures: ' + plan.imageFolder,
				'Images for data, helpers, styles and HTML/SVG elements show their visible use.',
				...files.map((file, i) => '[P' + (i + 1) + ']: ' + plan.imageBase + '/' + file)
			]
		: [];
	const shared = plan.modules
		.filter((part) => part.ownership === 'shared' && !atoms.includes(part))
		.map((part) => [partName(part), sharedStatus(part), users([part], plan), picture(part)]);
	if (atoms.length)
		shared.push([
			atoms.length + ' HTML/SVG elements',
			'existing / reuse',
			users(atoms, plan),
			picture(atoms[0])
		]);
	return { built, kept, shared, images };
}

function sharedStatus(part: Part) {
	if (part.status === 'new') return 'new';
	return part.builder ? 'existing / adapt' : 'existing / reuse';
}
