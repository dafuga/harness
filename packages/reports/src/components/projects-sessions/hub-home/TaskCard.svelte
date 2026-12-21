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
		action,
		map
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
		map?: { state: 'on' | 'offer'; tk?: { s: string }[] };
	} = $props();
	const mapTickets = $derived.by(() => {
		const order = ['done', 'work', 'you', 'wait', 'ready'];
		const rank = (s: string) => {
			const i = order.indexOf(s);
			return i < 0 ? order.length : i;
		};
		return [...(map?.tk ?? [])].sort((a, b) => rank(a.s) - rank(b.s));
	});
	const mapColor = (s: string) =>
		(
			{
				done: 'var(--ok)',
				work: 'var(--info)',
				you: 'var(--warn)',
				wait: 'var(--raised)',
				ready: 'var(--raised)'
			} as Record<string, string>
		)[s] ?? 'var(--raised)';
	const mapDone = $derived(mapTickets.filter((t) => t.s === 'done').length);
	const mapWork = $derived(mapTickets.filter((t) => t.s === 'work').length);
	const mapLabel = $derived(
		`Map: ${mapDone} of ${mapTickets.length} · ${mapWork} agent${mapWork === 1 ? '' : 's'} working`
	);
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
		{#if map?.state === 'offer'}
			<hx-div class="mut">Big task, needs a map</hx-div>
		{:else if map?.state === 'on' && mapTickets.length}
			<hx-div class="mgrid">
				<hx-div class="mbar" role="img" aria-label={mapLabel}>
					{#each mapTickets as ticket, i (i)}<hx-span
							class="seg"
							aria-hidden="true"
							style={`background:${mapColor(ticket.s)}`}
						></hx-span>{/each}
				</hx-div>
				<hx-div class="mut">{mapLabel}</hx-div>
			</hx-div>
		{/if}
		{#if action}<hx-button
				type="button"
				class={'btn sm' + (action.tone ? ' ' + action.tone : '')}
				onclick={action.run}>{action.label}</hx-button
			>{/if}
	{/if}
</hx-article>

<style>
	:global(.tc .mgrid) {
		display: grid;
		gap: 5px;
	}
	:global(.tc .mbar) {
		display: flex;
		gap: 3px;
	}
	:global(.tc .mbar .seg) {
		flex: 1;
		height: 7px;
		border-radius: 4px;
	}
</style>
