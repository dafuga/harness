import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { designPath } from '../../../../../packages/hub/src/lib/explorer/readPartContractAndMedia';
import { toPascalCase } from '../../../../core/case';
import type { FactoryJsonRecord } from '../factoryBuild.types';
import { wiring } from '../uiWiringPlan';
import { resolveOwner } from '../uiWiringRegistry';

const name = z.string().regex(/^[A-Za-z][\w-]{0,95}$/);
const names = z.array(name).default([]);
const pagesSchema = z.object({
	pages: z.record(
		z.string(),
		z.object({ name: z.string(), own: z.object({ a: names, s: names }).optional() })
	)
});
const designSchema = z.object({
	name,
	steps: z.array(
		z.object({
			id: name,
			summary: z.string(),
			inputs: z.array(z.string()).default([]),
			outputs: z.array(z.string()).default([]),
			outsideActions: z.array(z.string()).default([])
		})
	)
});
const planPath = z.string().regex(/^(?:[\w-]+\/)*plan\.json$/);
const read = (root: string, path: string): unknown =>
	JSON.parse(readFileSync(join(root, path), 'utf8'));

/** Factories named as the page's own in the Hub contract. No other factory can be bound. */
function ownFactories(root: string, page: string) {
	const { pages } = pagesSchema.parse(read(root, designPath));
	const own = Object.entries(pages).find(
		([, entry]) => toPascalCase(entry.name) + 'Page' === page
	)?.[1].own;
	if (!own) throw Error(`The Hub contract lists no page ${page}`);
	return [...own.a, ...own.s];
}

function describeFactory(root: string, factory: string) {
	const path = `designs/factories/${factory}/factory.json`;
	if (!existsSync(join(root, path))) return { name: factory, designed: false, steps: [] };
	const { steps } = designSchema.parse(read(root, path));
	return {
		name: factory,
		designed: true,
		steps: steps.map(({ id, summary, inputs, outputs, outsideActions }) => {
			// The hash covers the step's code, so one port is enough to ask for it.
			const [port, kind] = inputs.length ? [inputs[0], 'action'] : [outputs[0] ?? '', 'field'];
			const built = existsSync(
				join(root, `output/built-factories/${factory}/steps/${id}/${id}.ts`)
			);
			const owner = built ? resolveOwner(root, { factory, step: id, port, kind }) : null;
			return { id, summary, inputs, outputs, outsideActions, owner };
		})
	};
}

/** `wiring-files:read`: the page's own steps with their current hashes, and earlier bindings. */
export function readWiringFiles(root: string, request: FactoryJsonRecord) {
	const page = name.parse(request.page);
	const path = request.planPath === undefined ? undefined : planPath.parse(request.planPath);
	const plan = path && existsSync(join(root, path)) ? read(root, path) : {};
	const { pageBindings } = z
		.looseObject({ pageBindings: z.array(z.unknown()).default([]) })
		.parse(plan);
	return {
		page,
		factories: ownFactories(root, page).map((factory) => describeFactory(root, factory)),
		earlier: pageBindings
	};
}

/** `wiring-files:write`: the page's wiring beside its plan. The approved plan never changes. */
export function writeWiringFiles(root: string, request: FactoryJsonRecord) {
	const plan = planPath.parse(request.planPath);
	const data = wiring.parse(request.wiring);
	if (data.target !== request.page) throw Error('The wiring belongs to another page');
	if (data.issues.length) throw Error('Wiring with open issues is never written');
	const path = join(dirname(plan), 'ui-wiring.json');
	mkdirSync(join(root, dirname(plan)), { recursive: true });
	writeFileSync(join(root, path), JSON.stringify(data, null, '\t') + '\n');
	return { path };
}
