<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import Pill from '$reports/components/explorer-ui/explorer-kit/Pill.svelte';
	import ListRow from './ListRow.svelte';
	let {
		id,
		title,
		project,
		time,
		status,
		tone = '',
		layout = 'card',
		selected = false,
		context,
		summary,
		open,
		action
	}: {
		id: string;
		title: string;
		project?: string;
		time?: string;
		status: string;
		tone?: string;
		layout?: 'card' | 'row' | 'home';
		selected?: boolean;
		context?: string;
		summary?: string;
		open: (event: MouseEvent) => void;
		action?: { label: string; tone?: 'ok'; run: (event: MouseEvent) => void };
	} = $props();
</script>

<hx-article
	class={layout === 'home'
		? undefined
		: 'tc' + (layout === 'row' ? ' compact' : '') + (selected ? ' sel' : '')}
	data-part="TaskCard"
	data-harness-component="task-card"
	data-task-id={id}
>
	{#if layout === 'home'}
		<ListRow
			{title}
			quietLine={[project, status].filter(Boolean).join(' · ')}
			dotColor={tone === 'ok' ? 'ok' : 'warn'}
			{open}
			buttons={action ? [{ label: action.label, tone: action.tone }] : []}
			buttonTapped={(_, event) => action?.run(event)}
		/>
	{:else}
		<hx-div class="top"
			><Pill variant="compact">{project}</Pill><hx-span class="sp"></hx-span>{time}</hx-div
		>
		<hx-button type="button" class="ttl" onclick={open}>{title}</hx-button>
		<hx-div class="model"><hx-i class={'dot ' + tone}></hx-i>{status}</hx-div>
		{#if context}<hx-div class="mut">{context}</hx-div>{/if}
		{#if summary}<hx-div class="mut">{summary}</hx-div>{/if}
		{#if action}<hx-button
				type="button"
				class={'btn sm' + (action.tone ? ' ' + action.tone : '')}
				onclick={action.run}>{action.label}</hx-button
			>{/if}
	{/if}
</hx-article>
