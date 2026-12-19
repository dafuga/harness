<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_cbced5eyty -->
<script lang="ts">
	import type { DuetTaskScope } from '../../built/components/tasks-duet/duetTasks.types';
	let {
		scope = $bindable('all'),
		onChange
	}: { scope?: DuetTaskScope; onChange?: (s: DuetTaskScope) => void } = $props();
	function choose(value: DuetTaskScope) {
		scope = value;
		onChange?.(value);
	}
</script>

<hx-div class="seg ics" role="group" aria-label="Show" data-harness-component="scope-switch">
	<hx-button
		type="button"
		class={scope === 'all' ? 'on' : ''}
		aria-pressed={scope === 'all'}
		aria-label="All"
		title="All"
		onclick={() => choose('all')}
		><hx-svg viewBox="0 0 24 24" aria-hidden="true"
			><hx-svg-path d="m12 3.500 8.500 4.500-8.500 4.500L3.500 8z" /><hx-svg-path
				d="m4 12.200 8 4.300 8-4.300M4 16.200l8 4.300 8-4.300"
			/></hx-svg
		></hx-button
	><hx-button
		type="button"
		class={scope === 'work' ? 'on' : ''}
		aria-pressed={scope === 'work'}
		aria-label="Work"
		title="Work"
		onclick={() => choose('work')}
		><hx-svg viewBox="0 0 24 24" aria-hidden="true"
			><hx-svg-rect x="3.5" y="8" width="17" height="11.5" rx="2" /><hx-svg-path
				d="M9 8V6.3a1.8 1.8 0 0 1 1.8-1.8h2.4A1.8 1.8 0 0 1 15 6.3V8M3.5 13h17"
			/></hx-svg
		></hx-button
	><hx-button
		type="button"
		class={scope === 'personal' ? 'on' : ''}
		aria-pressed={scope === 'personal'}
		aria-label="Personal"
		title="Personal"
		onclick={() => choose('personal')}
		><hx-svg viewBox="0 0 24 24" aria-hidden="true"
			><hx-svg-circle cx="12" cy="8" r="3.8" /><hx-svg-path
				d="M4.8 20c.7-3.9 3.5-6 7.2-6s6.500 2.100 7.200 6"
			/></hx-svg
		></hx-button
	></hx-div
>
