// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import type { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { ExpectedCliError } from '../../../core/errors';
import type { BuildKind } from './buildStages.types';

const metadata = z.object({
	buildTarget: z.string().min(1),
	buildKind: z.enum(['component', 'page', 'feature']),
	buildTargetUnit: z.string().min(1).optional(),
	sourceRevision: z
		.string()
		.regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/)
		.optional(),
	reuseUnits: z.array(z.string().min(1)).default([]),
	buildUnits: z.array(z.string().min(1)).default([]),
	approvalItem: z.string().optional()
});

/** Discover an exact target binding only in the committed specification frontmatter. */
export async function buildPlanInput(tree: CommitTreeAdapter, kind: BuildKind, name: string) {
	const paths = (await tree.list()).filter(({ path }) =>
		/^specification\/features\/(?:planned|implemented)\/[\w-]+\.md$/.test(path)
	);
	const candidates = await Promise.all(
		paths.map(async ({ path }) => {
			const text = await tree.read(path);
			const header = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)?.[1];
			if (!header || !/^buildTarget:/m.test(header)) return undefined;
			const fields = metadata.parse(buildFields(header));
			if (fields.buildTarget === name && fields.buildKind === kind) return { ...fields, path };
			return undefined;
		})
	);
	const matches = candidates.filter((value) => value !== undefined);
	if (matches.length > 1)
		throw new ExpectedCliError('Multiple committed build inputs name the same target.');
	return matches[0];
}

function buildFields(header: string) {
	const fields: Record<string, unknown> = {};
	const lines = header.split(/\r?\n/);
	for (const [index, line] of lines.entries()) {
		const match =
			/^(buildTarget|buildKind|buildTargetUnit|sourceRevision|buildUnits|reuseUnits|approvalItem):\s*(.*)$/.exec(
				line
			);
		if (!match) continue;
		const [, key, value] = match;
		if (Object.hasOwn(fields, key))
			throw new ExpectedCliError('Duplicate build input field: ' + key);
		if (key !== 'buildUnits' && key !== 'reuseUnits') fields[key] = value;
		else if (value) fields[key] = JSON.parse(value);
		else {
			const ids: string[] = [];
			for (const next of lines.slice(index + 1)) {
				const item = /^\s+-\s+(\S+)\s*$/.exec(next);
				if (!item) break;
				ids.push(item[1]);
			}
			fields[key] = ids;
		}
	}
	return fields;
}
