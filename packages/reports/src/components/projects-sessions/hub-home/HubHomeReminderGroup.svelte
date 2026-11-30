<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_nns2urq6tm -->
<script lang="ts">
	import type {
		HomeChatReceipt,
		HomeReminder
	} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import type { HomeArea } from '$reports/lib/projects-sessions/hub-home/homeScope.types';
	import type { ReminderGroup } from '$reports/lib/projects-sessions/hub-home/reminderGroups.types';
	import type { SendHomeChat } from './hubHomeView.types';
	import HubHomeReminder from './HubHomeReminder.svelte';

	let {
		group,
		tag,
		now,
		send,
		receipt
	}: {
		group: ReminderGroup<HomeReminder>;
		/** The tag every row carries, where work and personal are listed together. */
		tag?: HomeArea;
		now: number;
		send: SendHomeChat;
		receipt: (id: string) => Promise<HomeChatReceipt>;
	} = $props();
	const heading = $derived(`hh-reminders-${group.id}`);
</script>

<hx-section class="hh-reminders-column" aria-labelledby={heading}>
	<hx-div class="hh-reminders-head">
		<hx-h3 class="hh-reminders-group" id={heading}>{group.label}</hx-h3>
		<hx-span class="hh-reminders-count">{group.rows.length}</hx-span>
	</hx-div>
	{#if group.rows.length}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users need to scroll long reminder groups.) -->
		<hx-div
			class="hh-reminders-scroll"
			role="group"
			aria-label={`${group.label} reminders`}
			tabindex="0"
		>
			<!-- One list in time order; each row names its project. -->
			<hx-ul class="hh-reminders-list" aria-label={group.label}>
				{#each group.rows as reminder (reminder.itemId)}
					<HubHomeReminder {reminder} {tag} {now} {send} {receipt} />
				{/each}
			</hx-ul>
		</hx-div>
	{:else}
		<hx-p class="hh-reminders-empty">{group.empty}</hx-p>
	{/if}
</hx-section>
