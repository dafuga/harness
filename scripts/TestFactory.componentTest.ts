// @harness-uid u_77v4uj76zq
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compile } from 'svelte/compiler';
import { design, componentSnapshot } from '../packages/engine/src/lib/development-tooling/design';
import { compose } from '../packages/engine/src/lib/development-tooling/compose';
import { designCatalog } from './DesignFactory.component';

const hub = designCatalog(join(import.meta.dirname, '..')).catalog;
const props = {
	draft: 'draft',
	send: 'send',
	discard: 'discard',
	edit: 'edit',
	onCopy: 'copy',
	editedByUser: 'edited'
};
for (const role of ['HubSendCard', 'DraftCard']) {
	const result = design(hub.items, [{ role, props }], './');
	assert.equal(result.views?.[0]?.component, 'DraftCard');
	assert.equal(result.catalog.DraftCard?.source, './projects-sessions/hub-home/DraftCard.svelte');
	assert.deepEqual(result.views?.[0]?.props, props);
}

const root = mkdtempSync(join(tmpdir(), 'design-catalog-'));
const path = join(root, 'designs/components.json');
const cli = (...args: string[]) =>
	JSON.parse(
		execFileSync('bun', ['src/cli/index.ts', 'design', '--root', root, ...args, '--json'], {
			encoding: 'utf8',
			stdio: 'pipe'
		})
	);
try {
	const source = join(root, 'src/components');
	mkdirSync(source, { recursive: true });
	const make = (name: string, type: string) => {
		writeFileSync(
			join(source, name + '.svelte'),
			'<script lang="ts">let {title}: { title: ' + type + ' } = $props();</script><p>{title}</p>'
		);
	};
	make('OldCard', 'string');
	make('RecordCard', 'string; selected?:boolean');
	make('ValueCard', 'number');
	make('ActionCard', 'string; submit:()=>void');
	make('SlotCard', 'Snippet');
	const cache = join(root, '.cache/harness/rbscd6');
	mkdirSync(cache, { recursive: true });
	writeFileSync(join(cache, 'recipe.json'), JSON.stringify({ catalog: { OldCard: {} } }));
	const preview = cli('rename', 'OldCard', 'SummaryCard');
	assert.equal(preview.applied, false);
	assert.deepEqual(preview.designs, ['Plans']);
	assert(!existsSync(path));
	assert.throws(() => cli('rename', 'OldCard', 'RecordCard', '--apply'), /already in use/);
	assert.throws(() => cli('rename', 'OldCard', '..\/bad', '--apply'));
	assert(!existsSync(path));
	cli('rename', 'OldCard', 'SummaryCard', '--apply');
	assert.equal(cli('components', 'OldCard')[0].name, 'SummaryCard');
	const intent = [{ role: 'old card', props: { title: 'label' } }];
	const render = () => design(designCatalog(root).catalog.items, intent, './');
	const renamed = render();
	assert.equal(renamed.catalog.SummaryCard?.source, './OldCard.svelte');
	const before = readFileSync(path, 'utf8');
	for (const other of ['ValueCard', 'SlotCard', 'ActionCard', 'UnknownCard', 'SummaryCard'])
		assert.throws(() => cli('merge', 'SummaryCard', other, '--apply'));
	assert.equal(cli('merge', 'SummaryCard', 'RecordCard').survivor, 'RecordCard.svelte');
	assert.equal(readFileSync(path, 'utf8'), before);
	cli('merge', 'SummaryCard', 'RecordCard', '--apply');
	const merged = render();
	assert.equal(merged.views?.[0]?.component, 'RecordCard');
	assert.equal(merged.catalog.RecordCard?.source, './RecordCard.svelte');
	const svelte = compose(merged.catalog, merged.views!);
	compile(svelte, { generate: 'server' });
	assert(!svelte.includes('OldCard'));
	const { rules } = designCatalog(root);
	assert.notDeepEqual(
		componentSnapshot(JSON.parse(before), renamed.catalog),
		componentSnapshot(rules, renamed.catalog)
	);
	assert.equal(componentSnapshot(rules, { Unrelated: {} }), undefined);
	assert(existsSync(join(source, 'OldCard.svelte')));
	assert.throws(() => cli('rename', 'RecordCard', 'OldCard', '--apply'), /already in use/);
	make('RecordCard', 'number');
	assert.throws(() => designCatalog(root), /Incompatible/);
	console.log(
		'Catalog previews, rename, merge, SSR compilation, rejection, stale design and source preservation passed'
	);
} finally {
	rmSync(root, { recursive: true, force: true });
}
