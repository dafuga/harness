import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import {
	parseHtml,
	queryAll,
	UnsupportedSelectorError
} from '../scripts/contract-tester/htmlQuery';
import { verifyLockedEvidence } from '../scripts/contract-tester/lockedEvidence';
import {
	checkPlainNodeRenderRow,
	createSsrHost,
	type SsrHost
} from '../scripts/contract-tester/nodeRenderCheck';
import type { LockedRow, NodeSsrCheck } from '../scripts/contract-tester/shadowTypes';

const root = fileURLToPath(new URL('../', import.meta.url));

test('9b: a thrown error must be the real class, not a look-alike with the same name', () => {
	const ev = { throws: 'TypeError: bad input' };
	expect(verifyLockedEvidence([], new TypeError('bad input'), ev).ok).toBe(true);
	const forged = Object.assign(new Error('bad input'), { name: 'TypeError' });
	expect(verifyLockedEvidence([], forged, ev).ok).toBe(false);
	expect(verifyLockedEvidence([], { name: 'TypeError', message: 'bad input' }, ev)).toMatchObject({
		ok: false,
		verdict: 'refused'
	});
	const sub = Object.setPrototypeOf(new TypeError('bad input'), Object.create(TypeError.prototype));
	expect(verifyLockedEvidence([], sub, ev).ok).toBe(false);
	class ValidationError extends Error {
		name = 'ValidationError';
	}
	const custom = { throws: { name: 'ValidationError', message: 'no' } };
	const resolveClass = (n: string) => (n === 'ValidationError' ? ValidationError : undefined);
	expect(verifyLockedEvidence([], new ValidationError('no'), custom, { resolveClass }).ok).toBe(
		true
	);
	expect(verifyLockedEvidence([], new ValidationError('no'), custom)).toMatchObject({
		ok: false,
		verdict: 'not-expressible'
	});
	const fake = Object.assign(new Error('no'), { name: 'ValidationError' });
	expect(verifyLockedEvidence([], fake, custom, { resolveClass }).ok).toBe(false);
	const remote = { checkedError: true, name: 'TypeError', message: 'bad input' } as const;
	expect(verifyLockedEvidence([], { ...remote, classMatched: true }, ev).ok).toBe(true);
	expect(verifyLockedEvidence([], { ...remote, classMatched: null }, ev).ok).toBe(false);
	expect(verifyLockedEvidence(['x'], undefined, { values: ['x'], throws: null }).ok).toBe(true);
});

const LIST = '<ul class="list"><li class="item">a</li><li class="item" data-k="x y">b</li></ul>';

test('3: htmlQuery supports combinators and compounds and throws on anything else', () => {
	const tree = parseHtml(`<div id="root">${LIST}<p><span class="item">c</span></p></div>`);
	expect(queryAll(tree, 'ul li.item')).toHaveLength(2);
	expect(queryAll(tree, 'div > li')).toHaveLength(0);
	expect(queryAll(tree, '#root > ul.list > li')).toHaveLength(2);
	expect(queryAll(tree, 'li[data-k="x y"], span.item')).toHaveLength(2);
	expect(queryAll(tree, '[data-k~=y]')).toHaveLength(1);
	for (const bad of ['li:first-child', 'ul + p', 'ul ~ p', 'li::before', 'ul >', '']) {
		expect(() => queryAll(tree, bad)).toThrow(UnsupportedSelectorError);
	}
});

const SELECT = 'packages/reports/src/components/shared-primitives/Select.svelte';

/** A host that renders `body` and whose unit owns exactly `ownedFiles` (null: no unit spec). */
function fakeHost(body: string, ownedFiles: string[] | null = [SELECT]): SsrHost {
	return {
		root: resolve(root),
		owned: () => ownedFiles?.map((file) => resolve(root, file)) ?? undefined,
		load: async () => ({ kind: 'ok', body: '', head: '' }),
		render: async () => ({ kind: 'ok', body, head: '' }),
		close: async () => {}
	};
}

function ssrRow(checks: NodeSsrCheck[], values: unknown[], componentFile = SELECT): LockedRow {
	return {
		caseId: 'r',
		kind: 'state',
		arrange: '',
		call: '',
		assert: '',
		evidence: { lane: 'node', values },
		ssr: { pkgDir: 'packages/reports', componentFile, checks }
	};
}

test('3: an unsupported selector is not-expressible, never a count of 0', async () => {
	const count = (selector: string, equals: number) =>
		ssrRow([{ kind: 'count', selector, equals }], [equals]);
	const host = fakeHost(LIST);
	expect((await checkPlainNodeRenderRow('u', count('ul li.item', 2), host))?.verdict).toBe(
		'proven'
	);
	expect((await checkPlainNodeRenderRow('u', count('ul li.item', 0), host))?.verdict).toBe(
		'refused'
	);
	const pseudo = await checkPlainNodeRenderRow('u', count('li:nth-child(3)', 0), host);
	expect(pseudo?.verdict).toBe('not-expressible');
});

test('6b: a synchronous infinite loop in a component is a typed timeout and the host recovers', async () => {
	const rel = `.lane-refusals-${process.pid}`;
	const dir = join(root, 'packages/reports', rel);
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, 'Loop.svelte'), '<script>\n\twhile (true) {}\n</script>\n<p>never</p>\n');
	writeFileSync(join(dir, 'Ok.svelte'), `${LIST}\n`);
	const file = (name: string) => `packages/reports/${rel}/${name}`;
	const host = createSsrHost(root, () => [
		resolve(root, file('Loop.svelte')),
		resolve(root, file('Ok.svelte'))
	]);
	try {
		const check: NodeSsrCheck[] = [{ kind: 'count', selector: 'ul li.item', equals: 2 }];
		const loop = await checkPlainNodeRenderRow(
			'u',
			ssrRow(check, [2], file('Loop.svelte')),
			host,
			1_500
		);
		expect(loop?.verdict).toBe('timeout');
		const ok = await checkPlainNodeRenderRow('u', ssrRow(check, [2], file('Ok.svelte')), host);
		expect(ok?.verdict).toBe('proven');
	} finally {
		await host.close();
		rmSync(dir, { recursive: true, force: true });
	}
}, 60_000);

test('an ssr row may only render a source file its unit owns, and is never proven otherwise', async () => {
	const check: NodeSsrCheck[] = [{ kind: 'count', selector: 'ul li.item', equals: 2 }];
	let rendered = 0;
	const counting = (owned: string[] | null): SsrHost => ({
		...fakeHost(LIST, owned),
		render: async () => {
			rendered += 1;
			return { kind: 'ok', body: LIST, head: '' };
		}
	});
	const other = 'packages/reports/src/components/Select.svelte';
	const foreign = await checkPlainNodeRenderRow('u', ssrRow(check, [2]), counting([other]));
	expect(foreign?.verdict).toBe('contract-defect');
	expect(foreign?.reason).toContain('not a source file owned by unit u');
	const noSpec = await checkPlainNodeRenderRow('u', ssrRow(check, [2]), counting(null));
	expect(noSpec?.verdict).toBe('contract-defect');
	const outside = await checkPlainNodeRenderRow(
		'u',
		ssrRow(check, [2], '../elsewhere/Select.svelte'),
		counting([SELECT])
	);
	expect(outside?.verdict).toBe('contract-defect');
	expect(rendered).toBe(0);
	const owned = await checkPlainNodeRenderRow('u', ssrRow(check, [2]), counting([SELECT]));
	expect(owned?.verdict).toBe('proven');
	expect(rendered).toBe(1);
});
