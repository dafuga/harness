<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_4jwmywrmxc -->
<script lang="ts">
	import type { CosTranscriptEntry } from '../../../../../../src/utils/projects-sessions/cosTranscript.types';
	import { renderSpecMarkdown } from '$reports/lib/projects-sessions/spec-view/renderSpecMarkdown';
	import type { HomeMessage } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import LinkifiedText from '$reports/components/shared-primitives/LinkifiedText.svelte';
	import { cosChatStatus } from './cosChatEntries';
	import { messageStatusText, runTime } from './hubHomePresentation';

	let { entries, pending = [] }: {
		entries?: CosTranscriptEntry[];
		pending?: HomeMessage[];
	} = $props();

	function markdown(text: string) {
		return (node: HTMLElement) => node.replaceChildren(renderSpecMarkdown({ markdown: text }, { textOnly: true }));
	}
</script>

{#each entries ?? [] as entry (entry.id)}
	{#if entry.kind === 'reset'}
		<hx-li class="hd-session-divider">{entry.text}</hx-li>
	{:else if entry.kind === 'system'}
		<hx-li class="hd-system">
			<hx-details>
				<hx-summary>Automated tick · {runTime(entry.at)}</hx-summary>
				<hx-div class="hd-markdown" {@attach markdown(entry.text)}></hx-div>
			</hx-details>
		</hx-li>
	{:else}
		<hx-li class="hh-msg" data-from={entry.kind === 'daniel' ? 'you' : 'agent'}>
			<hx-div class="hd-markdown" {@attach markdown(entry.text)}></hx-div>
			<hx-span class="hh-msg-at">
				{entry.messageId ? 'Delivered · ' : ''}{runTime(entry.at)}
			</hx-span>
		</hx-li>
	{/if}
{/each}

{#each pending as entry (entry.id)}
	{@const status = entries ? cosChatStatus(entry) : messageStatusText(entry, 'Chief of Staff')}
	<hx-li class="hh-msg" data-from={entry.from} data-status={entry.status}>
		<hx-p><LinkifiedText text={entry.text} /></hx-p>
		<hx-span class="hh-msg-at">
			{status ? `${status} · ${runTime(entry.at)}` : runTime(entry.at)}
		</hx-span>
	</hx-li>
{/each}
