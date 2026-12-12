import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { TemporaryRepo } from './temporary.types';

const base = 'packages/reports/src/';
export const path = base + 'components/panels/Panel.svelte';
export const tile = base + 'components/panels/entry.types.ts';
export const scope = base + 'lib/area.types.ts';
export const row = {
	path,
	part: 'summary',
	target: path,
	componentName: 'Panel',
	content: 'instructions',
	sharedDependencies: [],
	planSha256: 'c'.repeat(64)
};
export const source = `<script module lang="ts">export const example={private:'DO_NOT_SEND'}</script>
<script lang="ts">
import type {Snippet} from 'svelte';
import {type Area} from '$reports/lib/area.types';
import type {Entry as Tile, NotUsed} from './entry.types';
import {execute} from './runtime';
let {area,entries,extra}: {area:Area; entries:Tile[]; extra?:Snippet}=$props();
</script>`;
export const entries = `/** DO_NOT_SEND */
export interface Entry {id:string; label:string; amount:number; highlighted?:boolean}
export interface NotUsed {private:string}
export const example={label:'DO_NOT_SEND'};
throw new Error('NEVER EXECUTE');`;
export const area = "export type Area='north'|'south'|'both';export type Secret='unused';";
export function write(root: string, file: string, text: string) {
	mkdirSync(dirname(join(root, file)), { recursive: true });
	writeFileSync(join(root, file), text);
}
export function commit(repo: TemporaryRepo, component = source) {
	write(repo.root, path, component);
	repo.git('add', '--', 'packages');
	repo.git('commit', '-qm', 'pin');
	return repo.git('rev-parse', 'HEAD');
}
export function pin(repo: TemporaryRepo, component = source) {
	write(repo.root, scope, area);
	write(repo.root, tile, entries);
	return commit(repo, component);
}
