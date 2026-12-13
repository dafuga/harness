import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Command } from 'commander';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DesignCommand } from '../src/commands/planning-collaboration/DesignCommand';
import { withTempDir } from './support/temporary';

const { mockRenderCanvas } = vi.hoisted(() => ({
	mockRenderCanvas: vi.fn(
		async ({ out, boards }: { out: string; boards: { file: string }[] }) =>
			boards.map((board) => join(out, `${board.file.slice(0, -5)}.light.png`))
	)
}));

vi.mock('../src/services/planning-collaboration/design-canvas-service/renderCanvas', () => ({
	renderCanvas: mockRenderCanvas
}));

const COMPONENT = `<script module lang="ts">
	export const example = { active: false };
</script>
<script lang="ts">
	let { active = false, onToggle }: { active?: boolean; onToggle?: () => void } = $props();
</script>
<button type="button" onclick={onToggle}>{active ? 'On' : 'Off'}</button>
`;

function writeComponent(root: string): void {
	const file = join(root, 'packages/reports/src/built/ToggleButton.svelte');
	mkdirSync(join(file, '..'), { recursive: true });
	writeFileSync(file, COMPONENT);
}

describe('harness design component-sheet CLI', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		mockRenderCanvas.mockClear();
	});

	it('wires every-state PNGs and prints JSON receipt via DesignCommand', async () => {
		await withTempDir('component-sheet-cli-', async (root) => {
			writeComponent(root);
			const logs: string[] = [];
			vi.spyOn(console, 'log').mockImplementation((msg: unknown) => {
				logs.push(String(msg));
			});
			const program = new Command();
			new DesignCommand().register(program);
			await program.parseAsync([
				'node',
				'harness',
				'design',
				'--root',
				root,
				'component-sheet',
				'ToggleButton',
				'--json'
			]);
			expect(mockRenderCanvas).toHaveBeenCalledTimes(1);
			const receipt = JSON.parse(logs[0]);
			expect(receipt.name).toBe('ToggleButton');
			expect(receipt.errors).toEqual([]);
			expect(receipt.previews.map((p: { png: string | null }) => p.png)).toEqual([
				'desktop.light.png',
				'tablet.light.png',
				'mobile.light.png',
				'state-active-true.light.png'
			]);
		});
	});
});
