import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { z } from 'zod';
import type { Command } from 'commander';
import { bundleSchema, revision, reviewDesign } from './prototypeSchema';
import { createPrototype } from './prototypeRun';
import { planPrototypePage } from './prototypePlan';
import { prototypeHtml } from './prototypeView';
import { previewReferenceCrops, renderPrototypeReferenceCrops } from './prototypeReferenceCropper';
import { resolvePartReferenceCrops } from './prototypeReferenceCropsSchema';

function readBundle(file: string) {
	const raw = JSON.parse(readFileSync(file, 'utf8'));
	const bundle = bundleSchema.parse(raw);
	const { revision: hash, ...data } = raw;
	if (revision(data) !== hash) throw new Error('Prototype revision mismatch.');
	reviewDesign(bundle.design);
	if (bundle.design.pages.some((page) => !Object.hasOwn(bundle.plans, page.id)))
		throw new Error('Missing page plan.');
	return bundle;
}

export function commentRequest(file: string, prior?: ReturnType<typeof readBundle>) {
	const comment = z
		.strictObject({
			revision: z.string(),
			page: z.string(),
			text: z.string().trim().min(1).max(4000)
		})
		.parse(JSON.parse(readFileSync(file, 'utf8')));
	if (
		prior?.revision !== comment.revision ||
		!prior.design.pages.some((page) => page.id === comment.page)
	)
		throw new Error('Stale comment or unknown page.');
	return 'Edit page ' + comment.page + ' only. Reviewer comment: ' + comment.text;
}
function source(
	root: string,
	change: string | undefined,
	options: { new?: string; from?: string; revision?: string }
) {
	if (options.new ? options.from || change || options.revision : !options.from || !change)
		throw new Error('Use --new <idea> or --from <bundle> <change>.');
	const prior = options.from ? readBundle(resolve(root, options.from)) : undefined;
	if (options.revision && prior?.revision !== options.revision)
		throw new Error('Stale comment revision.');
	return prior;
}

export function registerPrototype(design: Command) {
	design
		.command('prototype [change]')
		.description('Create or extend a clickable prototype and plan changed pages.')
		.option('--new <idea>')
		.option('--from <bundle>')
		.option('--model <name>')
		.option('--plan-model <name>')
		.option('--out <folder>')
		.option('--revision <hash>')
		.option('--comment <file>', 'Apply a saved review comment to --from')
		.action(async (change, options) => {
			if (process.env.HARNESS_BUILD_MOCK === '1')
				throw new Error('Live prototype generation disabled in mock mode.');
			const root = resolve(design.opts().root ?? process.cwd());
			if (options.comment && (change || options.new))
				throw new Error('Use a comment or a request.');
			const prior = source(root, change ?? options.comment, options);
			const request = options.comment
				? commentRequest(resolve(root, options.comment), prior)
				: (options.new ?? change);
			const bundle = await createPrototype(root, request, prior, options);
			const out = resolve(root, options.out ?? 'output/prototypes/' + bundle.revision);
			mkdirSync(resolve(out, '..'), { recursive: true });
			mkdirSync(out);
			writeFileSync(join(out, 'prototype.json'), JSON.stringify(bundle, null, 2));
			writeFileSync(join(out, 'index.html'), prototypeHtml(bundle));
			console.log(
				JSON.stringify({ out, revision: bundle.revision, planned: bundle.changedPageIds })
			);
		});
}

export function registerPrototypePlan(plan: Command) {
	plan
		.command('prototype <bundle> <page>')
		.description('Plan a reviewed prototype page and optionally render reference crops.')
		.option('--model <name>', 'Planning subscription', 'muse-ember-1.1')
		.option('--out <dir>', 'Directory to save plan.json and reference-crops/.')
		.option('--approved-by <name>', 'Approver name required to render reference crops.')
		.option('--tracker-item <id>', 'Tracker approval item ID.')
		.action(async (file, id, options) => {
			if (process.env.HARNESS_BUILD_MOCK === '1')
				throw new Error('Live planning disabled in mock mode.');
			const bundle = readBundle(file);
			const page = bundle.design.pages.find((p) => p.id === id);
			if (!page) throw new Error('Unknown prototype page.');
			const planned = await planPrototypePage(page, process.cwd(), options.model, bundle.plans);
			if (!options.out) {
				console.log(JSON.stringify(planned, null, 2));
				return;
			}
			const rendered = await renderPrototypeReferenceCrops({
				root: process.cwd(),
				source: file,
				outDir: options.out,
				approval: {
					status: options.approvedBy ? 'approved' : 'unapproved',
					approvedBy: options.approvedBy,
					approvedAt: options.approvedBy ? new Date().toISOString() : undefined,
					trackerItem: options.trackerItem
				}
			});
			const components = planned.components.map((part) => ({
				...part,
				referenceCrops: resolvePartReferenceCrops(rendered.manifest, part.name)
			}));
			console.log(
				JSON.stringify(
					{
						...planned,
						components,
						referenceCropsPath: rendered.manifestPath,
						referenceCropsSha256: rendered.manifest.manifestSha256
					},
					null,
					2
				)
			);
		});
	registerReferenceCropsCommand(plan);
}

async function runReferenceCropsAction(
	source: string,
	options: {
		preview?: boolean;
		out: string;
		artifact?: string;
		prototypeVersion?: string;
		name?: string;
		mockFixture?: string;
		parts?: string[];
		layoutFrom?: string;
		states?: string[];
		approvedBy?: string;
		approvedAt?: string;
		proofSha256?: string;
		trackerItem?: string;
	}
) {
	const render = options.preview ? previewReferenceCrops : renderPrototypeReferenceCrops;
	const rendered = await render({
		root: process.cwd(),
		source,
		outDir: options.out,
		artifact: options.artifact,
		version: options.prototypeVersion,
		planName: options.name,
		mockFixtureSource: options.mockFixture,
		partsFilter: options.parts,
		layoutFrom: options.layoutFrom,
		statesFilter: options.states,
		approval: {
			status: options.approvedBy ? 'approved' : 'unapproved',
			approvedBy: options.approvedBy,
			approvedAt: options.approvedAt ?? (options.approvedBy ? new Date().toISOString() : undefined),
			proofSha256: options.proofSha256,
			trackerItem: options.trackerItem
		}
	});
	console.log(
		JSON.stringify(
			{
				outDir: rendered.outDir,
				planPath: rendered.planPath,
				manifestPath: rendered.manifestPath,
				manifestSha256: rendered.manifest.manifestSha256,
				prototype: rendered.manifest.prototype,
				cropCount: Object.keys(rendered.manifest.crops).length,
				missingCount: rendered.manifest.missing?.length ?? 0
			},
			null,
			2
		)
	);
}

function registerReferenceCropsCommand(plan: Command) {
	plan
		.command('reference-crops <source>')
		.description(
			'Render an approved prototype headless (phone, tablet, desktop) and crop every page and component into the plan.'
		)
		.requiredOption('--out <dir>', 'Plan output directory for plan.json and reference-crops/.')
		.option(
			'--preview',
			'Render unapproved review crops in a new directory without producing a plan.'
		)
		.option('--artifact <id>', 'Prototype artifact identifier.')
		.option('--prototype-version <ver>', 'Prototype version identifier.')
		.option('--approved-by <name>', 'Approver name proving the prototype is approved.')
		.option('--approved-at <iso>', 'ISO timestamp of prototype approval.')
		.option('--proof-sha256 <hex>', 'Explicit 64-hex approval proof digest.')
		.option('--tracker-item <id>', 'Tracker approval item ID.')
		.option('--mock-fixture <source>', 'Mock fixture source identifier.')
		.option('--name <name>', 'Plan name.')
		.option(
			'--layout-from <plan-dir>',
			'Add AppShell to a verified same-source Hub plan in a new output directory.'
		)
		.option('--parts <parts...>', 'Optional subset of part names to crop.')
		.option('--states <states...>', 'Optional subset of states to crop.')
		.action(runReferenceCropsAction);
}
