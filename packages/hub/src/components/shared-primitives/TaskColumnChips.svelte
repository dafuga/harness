<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import type { Columns } from './TaskColumnChips.types';

	let {
		columns,
		current,
		onPick
	}: {
		columns: Columns;
		current?: string;
		onPick: (id: Columns[number]['id']) => void;
	} = $props();
</script>

<hx-div class="chips only-p" role="group" aria-label="Task columns">
	{#each columns as col (col.id)}
		<hx-button
			type="button"
			class={current === col.id ? 'chip on' : 'chip'}
			aria-pressed={current === col.id}
			onclick={() => onPick(col.id)}
			>{col.label} <hx-span class="col-count">{col.tasks.length}</hx-span></hx-button
		>
	{/each}
</hx-div>
