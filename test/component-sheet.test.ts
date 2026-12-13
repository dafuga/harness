import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Command } from 'commander';
import { describe, expect, it } from 'vitest';
import { DesignCommand } from '../src/commands/planning-collaboration/DesignCommand';
import {
	buildComponentSheet,
	resolveComponentPath
} from '../src/commands/planning-collaboration/design-command/componentSheet';
import {
	deriveComponentStates,
	readComponentContract
} from '../src/commands/planning-collaboration/design-command/componentSheetContract';
import { factoryOwnershipFor } from '../src/commands/planning-collaboration/design-command/componentSheetOwnership';
import { withTempDir } from './support/temporary';

const SAMPLE_COMPONENT = `<!-- @harness-uid u_sample123 @harness-tier organism -->
<script module lang="ts">
	export const example = {
		tone: 'info',
		rows: [{ id: '1', name: 'Alpha' }],
		emptyText: 'Nothing here'
	};
</script>
<script lang="ts">
	import Badge from './Badge.svelte';
	import type { Snippet } from 'svelte';

	let {
		tone = 'info',
		compact = false,
		rows,
		emptyText,
		onSelect,
		children
	}: {
		tone?: 'info' | 'warn';
		compact?: boolean;
		rows: { id: string; name: string }[];
		emptyText?: string;
		onSelect?: (id: string) => void;
		children?: Snippet;
	} = $props();
</script>
<div class="sample" data-tone={tone} data-compact={compact}>
	{#if rows.length === 0}<p>{emptyText}</p>{:else}<Badge label={rows[0].name} />{/if}
	<button type="button" onclick={() => onSelect?.('1')}>Select</button>
	{@render children?.()}
</div>
<style>.sample { color: var(--hx-color-text); border-color: var(--hx-missing-token); }</style>
`;

const BADGE_COMPONENT = `<script lang="ts">
	let { label }: { label: string } = $props();
</script>
<span>{label}</span>
`;

function writeFile(root: string, rel: string, content: string): void {
	const full = join(root, rel);
	mkdirSync(join(full, '..'), { recursive: true });
	writeFileSync(full, content);
}

describe('component-sheet', () => {
	it('registers component-sheet on DesignCommand', () => {
		const program = new Command();
		new DesignCommand().register(program);
		const design = program.commands.find((cmd) => cmd.name() === 'design');
		const sub = design?.commands.find((cmd) => cmd.name() === 'component-sheet');
		expect(sub).toBeDefined();
		expect(sub?.options.map((opt) => opt.long)).toEqual(
			expect.arrayContaining(['--from', '--out', '--skip-png', '--json'])
		);
	});

	it('resolves built components before shared components and rejects invalid names', async () => {
		await withTempDir('component-sheet-resolve-', (root) => {
			writeFile(root, 'packages/reports/src/built/AlphaCard.svelte', BADGE_COMPONENT);
			writeFile(root, 'packages/reports/src/components/AlphaCard.svelte', BADGE_COMPONENT);
			const hit = resolveComponentPath(root, 'AlphaCard');
			expect(hit.relPath).toBe('packages/reports/src/built/AlphaCard.svelte');
			expect(hit.alsoFound).toEqual(['packages/reports/src/components/AlphaCard.svelte']);
			expect(() => resolveComponentPath(root, 'alpha-card')).toThrow(/PascalCase/);
			expect(() => resolveComponentPath(root, 'MissingCard')).toThrow(/no component named/);
			expect(() => resolveComponentPath(root, 'AlphaCard', 'missing.ts')).toThrow(
				/not a component file/
			);
		});
	});

	it('reads contract inputs, actions, composed components and derives states', () => {
		const contract = readComponentContract(
			SAMPLE_COMPONENT,
			'packages/reports/src/built/SampleCard.svelte',
			'SampleCard'
		);
		expect(contract.uid).toBe('u_sample123');
		expect(contract.tier).toBe('organism');
		expect(contract.composed).toEqual(['Badge']);
		expect(contract.props.find((p) => p.name === 'onSelect')?.kind).toBe('callback');
		expect(contract.props.find((p) => p.name === 'children')?.kind).toBe('snippet');
		expect(contract.props.find((p) => p.name === 'compact')?.defaultText).toBe('false');
		const states = deriveComponentStates(contract);
		expect(states.map((s) => s.id)).toEqual(['tone-warn', 'compact-true', 'rows-empty']);
	});

	it('reads factory ownership directly and via composing built components', async () => {
		await withTempDir('component-sheet-own-', (root) => {
			writeFile(
				root,
				'packages/reports/src/built/Shell.svelte',
				'<script lang="ts">import Inner from \'./Inner.svelte\';</script><Inner />'
			);
			writeFile(root, 'packages/reports/src/built/Inner.svelte', '<div/>');
			writeFile(
				root,
				'packages/reports/specification/hub-pages-command-bindings.json',
				JSON.stringify({
					plans: [
						{
							plan: 'Shell-1',
							target: 'Shell',
							bindings: [
								{
									component: 'packages/reports/src/built/Shell.svelte',
									prop: 'save',
									factory: 'ShellFactory',
									step: 'save-step'
								}
							]
						}
					]
				})
			);
			const inner = factoryOwnershipFor(root, 'packages/reports/src/built/Inner.svelte');
			expect(inner.composedBy).toEqual(['packages/reports/src/built/Shell.svelte']);
			expect(inner.records).toHaveLength(1);
			expect(inner.records[0]).toMatchObject({ factory: 'ShellFactory', step: 'save-step' });
		});
	});

	it('builds sheet.html with artboards, contract tables, and unresolved token warning', async () => {
		await withTempDir('component-sheet-build-', async (root) => {
			writeFile(
				root,
				'packages/reports/src/lib/styles/app-tokens.css',
				':root{--hx-color-background:#fff;--hx-color-text:#111;}'
			);
			writeFile(root, 'packages/reports/src/built/Badge.svelte', BADGE_COMPONENT);
			writeFile(root, 'packages/reports/src/built/SampleCard.svelte', SAMPLE_COMPONENT);
			const result = await buildComponentSheet({
				root,
				name: 'SampleCard',
				skipPngRender: true
			});
			expect(result.errors).toEqual([]);
			expect(result.previews).toHaveLength(6);
			expect(existsSync(result.sheetHtml)).toBe(true);
			expect(existsSync(join(result.outDir, 'artboards/desktop.html'))).toBe(true);
			expect(existsSync(join(result.outDir, 'artboards/state-tone-warn.html'))).toBe(true);
			const html = readFileSync(result.sheetHtml, 'utf8');
			expect(html).toContain('<h2>Inputs</h2>');
			expect(html).toContain('<h2>Outputs</h2>');
			expect(html).toContain('<h2>Actions</h2>');
			expect(html).toContain('<h2>States</h2>');
			expect(html).toContain('<h2>Factory ownership</h2>');
			expect(html).toContain('--hx-missing-token');
		});
	});

	it('records an honest gap without guessing props when no module example exists', async () => {
		await withTempDir('component-sheet-noex-', async (root) => {
			writeFile(root, 'packages/reports/src/built/Badge.svelte', BADGE_COMPONENT);
			const result = await buildComponentSheet({ root, name: 'Badge', skipPngRender: true });
			expect(result.errors).toEqual([]);
			expect(result.previews).toEqual([]);
			const html = readFileSync(result.sheetHtml, 'utf8');
			expect(html).toContain('No module example declared');
			expect(html).toContain('No module example, so no states can be rendered.');
		});
	});
});
