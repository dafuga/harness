<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type {
		PreviewPlatformConsoleData,
		PreviewPlatformOption
	} from './previewHeader.types';
	import './PreviewConsoleView.css';

	let {
		platform,
		pageName,
		consoleData
	}: {
		platform: PreviewPlatformOption;
		pageName?: string;
		consoleData: PreviewPlatformConsoleData;
	} = $props();
</script>

<hx-div class="plf-v" class:cli={platform.id === 'cli'}>
	<hx-p class="plf-h">
		{consoleData.command ?? `${pageName || 'This page'} has no screen on ${platform.name}`}
	</hx-p>
	<hx-p class="plf-mut">
		{consoleData.running.length
			? `${consoleData.running.length} ${consoleData.running.length === 1 ? 'part runs' : 'parts run'} here.`
			: `Nothing of this page runs on ${platform.name}.`}
	</hx-p>
	{#if consoleData.running.length}
		<hx-div class="plf-g">
			<hx-h4>Runs on {platform.name}</hx-h4>
			{#each consoleData.running as row (row.id)}
				<hx-div class="plf-r" data-m={row.id}>
					<hx-div class="plf-rt">
						<hx-strong>{row.id}</hx-strong>
						{#if row.description}<hx-span class="plf-mut">{row.description}</hx-span>{/if}
					</hx-div>
					{#if row.buildState}
						<hx-span
							class="plf-st"
							class:info={row.buildState === 'building'}
							class:ok={row.buildState === 'built'}
						>
							{row.buildState === 'none' ? 'not built' : row.buildState}
						</hx-span>
					{/if}
				</hx-div>
			{/each}
		</hx-div>
	{/if}
	{#if consoleData.endpoints.length}
		<hx-div class="plf-g">
			<hx-h4>{platform.id === 'cli' ? 'Calls' : 'Answers'}</hx-h4>
			{#each consoleData.endpoints as ep}<hx-code class="plf-e">{ep}</hx-code>{/each}
		</hx-div>
	{/if}
	{#if consoleData.notHere.length}
		<hx-div class="plf-g">
			<hx-h4>Not here</hx-h4>
			{#each consoleData.notHere.slice(0, 8) as row (row.id)}
				<hx-div class="plf-r plf-off" data-m={row.id}>
					<hx-div class="plf-rt">
						<hx-strong>{row.id}</hx-strong>
						{#if row.description}<hx-span class="plf-mut">{row.description}</hx-span>{/if}
					</hx-div>
				</hx-div>
			{/each}
		</hx-div>
	{/if}
</hx-div>
