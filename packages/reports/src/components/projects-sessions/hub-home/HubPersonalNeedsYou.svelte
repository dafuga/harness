<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_j6x62wz6ol -->
<script lang="ts">
	import HubReplyListCard from './HubReplyListCard.svelte';
	import type { HubPersonalNeedsYouProps } from './HubPersonalNeedsYou.types';

	let { linkedComputers, scopedReplies, scope, openTasks, openReply, sendReply }: HubPersonalNeedsYouProps =
		$props();
</script>

{#if scopedReplies.length}
	<hx-section class="hp-section" aria-label="Needs you">
		<hx-div class="hp-section-head">
			<hx-h2 class="hp-section-title">Needs you</hx-h2>
			<hx-button type="button" class="hp-secondary-btn" onclick={openTasks}
				>Open Tasks</hx-button
			>
		</hx-div>
		<hx-ul class="hp-reply-list" aria-label="Needs you items">
			{#each scopedReplies as pair (pair.task.id)}
				<HubReplyListCard
					task={pair.task}
					draft={pair.draft}
					{scope}
					open={openReply}
					send={sendReply}
				/>
			{/each}
		</hx-ul>
	</hx-section>
{/if}

<hx-p class="hp-section-meta">
	{linkedComputers
		? `${linkedComputers} linked computer${linkedComputers === 1 ? '' : 's'} shared across Work and Personal.`
		: 'Computers are shared across Work and Personal.'}
</hx-p>
