import { describe, expect, test } from 'vitest';
import {
	importCandidates,
	importSpecifiers
} from '../../../src/commands/development-tooling/build-command/componentRegistryImports';

const folder = 'packages/hub/src/components';
const row = `${folder}/shared-primitives/DestinationRow.svelte`;
const aliases = { $shared: '../reports/src/components', $reports: '../reports/src' };

const component = `<script lang="ts">
	import { onMount } from 'svelte';
	import LabelValuePair from './LabelValuePair.svelte';
	import type { Row } from "../rows/Row.types";
	import Modal, {
		example
	} from '$shared/Modal.svelte';
	import './row.css';
	export { helper } from './helper';
	// import Old from './Old.svelte';
	/* import Older from './Older.svelte'; */
	const lazy = () => import('./Lazy.svelte');
	import icon from './icon.svg?raw';
</script>
<!-- import Gone from './Gone.svelte' -->
<a href="https://example.invalid/from">from here</a>
<style>
	@import './tokens.css';
</style>
`;

describe('the imports a component file names', () => {
	test('every specifier is read once, as written, and none from a comment', () => {
		expect(importSpecifiers(component)).toEqual([
			...['svelte', './LabelValuePair.svelte', '../rows/Row.types', '$shared/Modal.svelte'],
			...['./row.css', './helper', './Lazy.svelte', './icon.svg', './tokens.css']
		]);
	});

	test('a relative import names a file beside the importer, whatever its extension', () => {
		expect(importCandidates(row, './LabelValuePair.svelte', aliases)[0]).toBe(
			`${folder}/shared-primitives/LabelValuePair.svelte`
		);
		expect(importCandidates(row, '../rows/Row.types', aliases)).toContain(
			`${folder}/rows/Row.types.ts`
		);
		expect(importCandidates(row, '../../lib/stores/workspace.svelte', aliases)).toContain(
			'packages/hub/src/lib/stores/workspace.svelte.ts'
		);
		expect(importCandidates(row, './helper.js', aliases)).toContain(
			`${folder}/shared-primitives/helper.ts`
		);
		expect(importCandidates(row, './native-approval', aliases)).toContain(
			`${folder}/shared-primitives/native-approval/index.ts`
		);
	});

	test('an alias import is read from the importer’s package, the longest alias first', () => {
		expect(importCandidates(row, '$shared/Modal.svelte', aliases)[0]).toBe(
			'packages/reports/src/components/Modal.svelte'
		);
		expect(importCandidates(row, '$reports/helpers/strings/shortCommit', aliases)).toContain(
			'packages/reports/src/helpers/strings/shortCommit.ts'
		);
		expect(importCandidates(row, '$lib/format', {})).toContain('packages/hub/src/lib/format.ts');
	});

	test('a package or a framework module names no file of the repository', () => {
		for (const specifier of ['svelte', 'svelte/server', '$app/paths', 'collaboration', '@scope/x'])
			expect(importCandidates(row, specifier, aliases)).toEqual([]);
	});
});
