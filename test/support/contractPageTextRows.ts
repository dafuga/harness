import { resolve } from 'node:path';
import type { SsrHost } from '../../scripts/contract-tester/nodeRenderCheck';
import type { LockedRow, NodeSsrCheck } from '../../scripts/contract-tester/shadowTypes';
import { repoRoot } from './contractBrowserFixtures';

const OWNED = 'packages/reports/src/components/shared-primitives/Select.svelte';

/** One chat line as the server renders it: the author prefix ends in a space. */
export const LINE =
	'<li class="chat-message user">\n\t<span class="chat-author">You: </span>hi\n</li>';

/** The same line as a component, with the author prefix given. */
export const lineSource = (author: string) =>
	`<ol><li class="chat-message">\n\t<span class="chat-author">{'${author}'}</span>hi\n</li></ol>\n`;

const renders = (body: string): SsrHost => ({
	root: resolve(repoRoot),
	owned: () => [resolve(repoRoot, OWNED)],
	load: async () => ({ kind: 'ok', body: '', head: '' }),
	render: async () => ({ kind: 'ok', body, head: '' }),
	close: async () => {}
});

/** A node render row with one check and one locked value, rendered as `body`. */
export function renderedRow(check: Record<string, unknown>, locked: unknown, body = LINE) {
	const row: LockedRow = {
		caseId: 'r',
		kind: 'state',
		arrange: '',
		call: '',
		assert: '',
		evidence: { lane: 'node', values: [locked] },
		ssr: { pkgDir: 'packages/reports', componentFile: OWNED, checks: [check as NodeSsrCheck] }
	};
	return { row, host: renders(body) };
}

/** A pipeline fixture row with one read; `locked` is the one value its evidence holds. */
export function fixtureRow(
	file: string,
	check: { read: string; selector: string; expect: string },
	locked: string
): LockedRow {
	const fixture = {
		file,
		props: null,
		answers: [],
		bindings: [],
		children: null,
		path: null,
		actions: [],
		checks: [{ role: null, name: null, of: null, ...check }]
	};
	const evidence = { lane: 'browser' as const, values: [locked], throws: null };
	return {
		caseId: check.read,
		kind: 'state',
		arrange: '',
		call: '',
		assert: '',
		evidence,
		fixture
	};
}
