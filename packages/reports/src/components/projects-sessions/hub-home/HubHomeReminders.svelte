<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_vrrs2tfb4l -->
<script lang="ts">
	import type {
		HomeChatReceipt,
		HomeReminder
	} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import { areaTag, inHomeScope } from '$reports/lib/projects-sessions/hub-home/homeScope';
	import type { HomeScope } from '$reports/lib/projects-sessions/hub-home/homeScope.types';
	import { reminderGroups } from '$reports/lib/projects-sessions/hub-home/reminderGroups';
	import type { SendHomeChat } from './hubHomeView.types';
	import HubHomeReminderGroup from './HubHomeReminderGroup.svelte';

	let {
		reminders,
		now,
		scope = 'both',
		send,
		receipt
	}: {
		/** The reminders of the chosen area. */
		reminders: HomeReminder[];
		now: number;
		/** Work or Personal lists one group; Both lists the two, each row with its tag. */
		scope?: HomeScope;
		send: SendHomeChat;
		receipt: (id: string) => Promise<HomeChatReceipt>;
	} = $props();
	const groups = $derived(
		reminderGroups(reminders, (reminder) => reminder).filter(({ id }) => inHomeScope(scope, id))
	);
</script>

<hx-section class="hh-reminders" aria-labelledby="hh-reminders-title">
	<hx-div class="hh-section-head">
		<hx-h2 class="hh-section-title" id="hh-reminders-title">Upcoming reminders</hx-h2>
		{#if reminders.length}<hx-span class="hh-section-count"
				>{reminders.length} in the next 14 days</hx-span
			>{/if}
	</hx-div>
	<hx-div class="hh-reminders-groups" data-groups={groups.length}>
		{#each groups as group (group.id)}
			<HubHomeReminderGroup {group} tag={areaTag(scope, group.id)} {now} {send} {receipt} />
		{/each}
	</hx-div>
</hx-section>
