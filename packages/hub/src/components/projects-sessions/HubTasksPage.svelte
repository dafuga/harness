<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_f66jrkljhj -->
<script lang="ts">
	import HubHomeBoard from '$reports/components/projects-sessions/hub-home/HubHomeBoard.svelte';
	import type { BoardProps } from '$reports/components/projects-sessions/hub-home/hubHomeBoardView.types';
	import TagChip from '../shared-primitives/TagChip.svelte';
	import HubTasksToolbar from './HubTasksToolbar.svelte';

	let props: BoardProps = $props();
</script>

<HubHomeBoard {...props} tasksBoard={{ toolbar: HubTasksToolbar, tag: TagChip }} />
