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
	import ScopeSwitch from '$reports/components/projects-sessions/hub-home/ScopeSwitch.svelte';
</script>

<ScopeSwitch
	iconsOnly
	value={scope === 'all' ? 'both' : scope}
	onChange={(value) => choose(value === 'both' ? 'all' : value)}
/>
