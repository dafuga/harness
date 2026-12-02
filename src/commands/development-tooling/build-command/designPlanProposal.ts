// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { designRouteChoice } from '../../../utils/agents-providers/designTaskRoute';
import {
	ladderFrom,
	parseTrackerModelSpec
} from '../../../utils/agents-providers/parseTrackerModelSpec';
import { parseTrackerModelStatus } from '../../../utils/agents-providers/parseTrackerModelStatus';
import { structuredDesignCall } from '../../../adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import type { designPlanCatalog } from './designPlanCatalog';

export const planProposal = z.object({
	parts: z.array(
		z.object({
			name: z.string(),
			node: z.number().int(),
			existing: z.string(),
			role: z.enum(['page', 'section', 'shared']),
			status: z.enum(['build', 'adapt', 'reuse']),
			change: z.string(),
			uses: z.array(z.string())
		})
	),
	data: z.array(
		z.object({
			unit: z.string(),
			name: z.string(),
			description: z.string(),
			usedBy: z.array(z.string())
		})
	)
});
type Catalog = Awaited<ReturnType<typeof designPlanCatalog>>;

export interface ProposalInput {
	name: string;
	nodes: unknown;
	catalog: Catalog;
	cwd: string;
	budget: number;
	feedback?: string;
}
export async function proposeDesignPlan(input: ProposalInput) {
	const { name, cwd, budget } = input;
	const status = await readFile(join(homedir(), 'coding/model-status.md'), 'utf8').catch(
		(e: unknown) => {
			if (e instanceof Error && 'code' in e && e.code === 'ENOENT') return '';
			throw e;
		}
	);
	const route = designRouteChoice(
		{ title: name, notes: 'design-tier: variant' },
		parseTrackerModelStatus(status)
	);
	const selected = parseTrackerModelSpec(route.spec, ladderFrom());
	const prompt = proposalPrompt(input);
	const start = performance.now();
	console.error('Plan model: ' + selected.model + ' (' + selected.effort + '); tier ' + route.tier);
	const result = await structuredDesignCall(cwd, {
		model: selected.model,
		effort: selected.effort,
		prompt,
		schema: planProposal,
		budget,
		signal: AbortSignal.timeout(360000)
	});
	const measurement = {
		model: result.model,
		effort: selected.effort,
		costUsd: result.costUsd,
		minutes: (performance.now() - start) / 60000,
		usage: result.usage
	};
	console.error('Plan model receipt: ' + JSON.stringify(measurement));
	return { proposal: planProposal.parse(result.data), measurement };
}

function proposalPrompt({ name, nodes, catalog, feedback }: ProposalInput) {
	const index = (units: Catalog['entries']) =>
		units.map((e, i) => [
			i,
			e.title,
			e.kind,
			e.path.split('/').at(-1),
			e.responsibility.slice(0, 140),
			e.manifest.dependencies.flatMap((edge) => {
				const i = units.findIndex((u) => u.id === edge.unit);
				return i >= 0 ? [i] : [];
			})
		]);
	const data = catalog.data.map((e, i) => [
		i,
		e.title,
		e.path.split('/').at(-1),
		e.manifest.owns.source.flatMap((path) =>
			[...(catalog.imports.get(path) ?? [])].map((v) => v.split('/').at(-1))
		),
		e.responsibility.slice(0, 140)
	]);
	return [
		'Generate the component and data plan for ' +
			name +
			' from this actual desktop artboard. No code.',
		'Select ONLY visible components in the main page region. The root uses node 0; list it first. Separate page-specific functional sections, repeated/shared components, and reusable controls. Avoid redundant atoms, global chrome, unseen dialogs or other screens. Keep distinct visible shared controls even inside a section. Use a single representative visible node per component; a container and a frame may share a node.',
		'Component catalog entries include imported component indices. Match existing imported controls to their actual visual roles first. Do not confuse an existing primitive with a new wrapper around it.',
		'Identify visible primitives that repeat within groups or across screens: headings, frames, tables of settings, recurring rows, progress meters, inline inputs, and distinct actions. Include one representative per capability only if present. A section owns page-specific state; a generic input, label/value row or frame is shared. Give functional names independent of list content.',
		'Never assign one catalog index to more than one row. If a parent currently contains inline markup for a proposed child, use empty existing for the child. Repeated instances of a control share one component row. Use each existing module ID only for the same UI responsibility. Use different shared controls when behavior and markup differ.',
		'For each part give plain English sentence-case name, node number, actual visible child component names under uses, role, concise concrete behavior/change. Names and uses match exactly. The root must reach every part. existing is a numeric string from the component catalog, or empty for new parts. Prefer existing shared library controls over creating duplicates. New parts use build; existing parts use adapt or reuse; the target is adapt if existing. Do not claim pending work already exists.',
		'The data catalog is the code-traced inventory of THIS screen, including stores and mutations reached through runtime callers. Return one short row for EVERY entry. In the unit field give its numeric index. Use a distinct plain English name (not the code identifier); distinguish a data type file from its implementation. Describe how that module serves this screen, distinguishing mock and live paths. Do not invent effects. The script fills in verified callers.',
		...(feedback ? ['Correct this validation failure: ' + feedback] : []),
		'Design nodes (i,parent,tag,classes,label,position): ' + JSON.stringify(nodes),
		'Component catalog: ' + JSON.stringify(index(catalog.visible)),
		'Target catalog index: ' + catalog.visible.findIndex((x) => x.id === catalog.target),
		'Data catalog: ' + JSON.stringify(data)
	].join('\n');
}
