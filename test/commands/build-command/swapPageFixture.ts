import { judgePart } from '../../../src/commands/development-tooling/build-command/part-tester/judgePart';
import type { PartTools } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import {
	findText,
	sightText
} from '../../../src/commands/development-tooling/build-command/part-tester/partVisibility';

export type Props = Record<string, string>;
/** One text a built part draws: at every width, or only on screens up to `upTo` px wide. */
export type Drawn = string | { text: string; upTo: number };
/** A built part as the texts it draws, in document order, for the props it is given. */
export type Built = (props: Props) => Drawn[];

interface Asked {
	html: string;
	viewport: { width: number };
	rows: { value: string }[];
	values: string[];
}

/** The page's answer with the tester's own text rule over the texts the part draws at a width. */
function looked({ html, viewport, rows, values }: Asked, counted: boolean) {
	const drawn = (JSON.parse(/<!--(.*)-->/.exec(html)![1]) as Drawn[]).flatMap((entry) => {
		if (typeof entry === 'string') return [entry];
		return viewport.width <= entry.upTo ? [entry.text] : [];
	});
	const texts = drawn.map((text, at) => ({
		...{ text, hidden: '' },
		edges: [at * 80, 0, at * 80 + 70, 18] as [number, number, number, number]
	}));
	return {
		...{ built: null, texts: drawn },
		rows: rows.map((row) => sightText(texts, row.value)),
		values: values.map((value) => (findText(texts, value) ? 'text' : '')),
		...(counted ? { valueTimes: values.map((value) => sightText(texts, value).count) } : {})
	};
}

/**
 * The swap failures of the tester over a part whose texts it is told: no browser and no project.
 * The page answers as the real one does: each value shown or not, and how many times (left out
 * with `counted` false, as a page answer from before the counts).
 */
export async function swapped(
	rows: object,
	example: Props,
	built: Built,
	...[kind = 'component', counted = true]: [kind?: string, counted?: boolean]
) {
	const renderer = {
		project: { root: '.', styles: [], html: '' },
		part: async () => ({
			html: (props: Props) => ({ head: '', body: `<!--${JSON.stringify(built(props))}-->` })
		}),
		styles: async () => ''
	};
	const input = { repo: '.', kind, target: 'Part.svelte', rows, out: '.', stem: 'p' };
	const tools = { renderer, page: { look: async (asked: Asked) => looked(asked, counted) } };
	const report = await judgePart(
		{ ...input, props: example } as never,
		tools as unknown as PartTools
	);
	const swap = report.failures.filter((failure) => failure.check === 'swap');
	return swap.map(({ row, expected }) => `${row}: ${expected}`);
}
