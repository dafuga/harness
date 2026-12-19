import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { z } from 'zod';
import type { Command } from 'commander';
import { bundleSchema, revision, reviewDesign } from './prototypeSchema';
import { createPrototype } from './prototypeRun';
import { planPrototypePage } from './prototypePlan';
import { prototypeHtml } from './prototypeView';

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
		.description('Plan a reviewed prototype page.')
		.option('--model <name>', 'Planning subscription', 'muse-ember-1.1')
		.action(async (file, id, options) => {
			if (process.env.HARNESS_BUILD_MOCK === '1')
				throw new Error('Live planning disabled in mock mode.');
			const bundle = readBundle(file);
			const page = bundle.design.pages.find((p) => p.id === id);
			if (!page) throw new Error('Unknown prototype page.');
			console.log(
				JSON.stringify(
					await planPrototypePage(page, process.cwd(), options.model, bundle.plans),
					null,
					2
				)
			);
		});
}
