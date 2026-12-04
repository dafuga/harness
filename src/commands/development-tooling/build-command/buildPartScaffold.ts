// @harness-uid u_kw7hf3onif
import { posix } from 'node:path';
import { scaffoldSource } from '../../../workflows/projects-sessions/generate-code/scaffoldSource';
import type { PartScaffold, PartScaffoldInput } from './buildPartScaffold.types';

/** The assertion a seeded test fails on until its worker writes the real ones. */
export const scaffoldTestMarker = 'Scaffold: replace this with the visible text of the design.';

const fromHere = (from: string, to: string) => {
	const path = posix.relative(posix.dirname(from), to);
	return path.startsWith('.') ? path : './' + path;
};

const levels = { component: 'molecule', section: 'organism', layout: 'organism' } as const;

/** Pure: the tier the generator gives a part: a shared part is a molecule, a section an organism. */
export const scaffoldTier = (kind: PartScaffoldInput['kind']): 'page' | 'molecule' | 'organism' =>
	kind === 'page' ? 'page' : levels[kind];

/**
 * Pure: the scaffold a part task starts from: the same template `harness generate` writes for
 * its kind (the view template for the page, the component template for the rest), at the part's
 * own path. With the package's atom library it carries the tier and atoms lines and atom calls.
 */
export function partScaffold(part: PartScaffoldInput, atoms?: string): PartScaffold {
	const target =
		part.kind === 'page'
			? scaffoldSource({ kind: 'view', name: part.component, path: part.target, atoms })
			: scaffoldSource({
					...{ kind: 'component', name: part.component, level: levels[part.kind] },
					...{ path: part.target, atoms }
				});
	return { shape: atoms ? 'atomic' : 'plain', target, test: partTestScaffold(part) };
}

/** Pure: a part's starting test: its import, the text helper, and one assertion left to replace. */
export function partTestScaffold(part: PartScaffoldInput): string {
	return [
		"import { render } from 'svelte/server';",
		"import { expect, test } from 'vitest';",
		`import ${part.component} from '${fromHere(part.test, part.target)}';`,
		'',
		'/** The text a person reads in the rendered markup. */',
		'const visibleText = (body: string) =>',
		'\tbody',
		"\t\t.replace(/<style[\\s\\S]*?<\\/style>/g, '')",
		"\t\t.replace(/<[^>]+>/g, ' ')",
		"\t\t.replace(/\\s+/g, ' ')",
		'\t\t.trim();',
		'',
		`test('${part.component} shows its design', () => {`,
		`\tconst { body } = render(${part.component}, { props: {} as never });`,
		`\texpect(visibleText(body)).toBe('${scaffoldTestMarker}');`,
		'});',
		''
	].join('\n');
}
