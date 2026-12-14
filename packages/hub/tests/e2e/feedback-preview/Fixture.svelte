<script lang="ts">
	import HubPagesShell from '../../../../reports/src/built/components/HubPagesShell.svelte';
	import FeedbackWidget from '../../../src/components/projects-sessions/FeedbackWidget.svelte';
	import {
		feedbackSender,
		type Sender
	} from '../../../src/components/projects-sessions/feedbackDelivery';
	const bridge = (window as Window & { feedbackTestSubmit?: Sender }).feedbackTestSubmit;
	const delivery =
		import.meta.env.MODE === 'test' && bridge
			? { mock: false, send: bridge }
			: feedbackSender(
					import.meta.env.MODE,
					location.search === '?fail' ? 'failure' : 'success',
					() => {
						throw Error('Network forbidden');
					}
				);
</script>

<HubPagesShell pathname="/tasks" activeScopeWorkPersonal="work" accountIdentityNameAvatar="A">
	{#snippet feedbackAction()}
		<FeedbackWidget {...delivery} />
	{/snippet}
	<section>
		<strong>MOCK</strong>
		<h1>Tasks</h1>
		<p>Review the draft schedule with the team.</p>
		<button id="example" type="button">Open schedule</button>
		<p data-sensitive>Private example</p>
		{#each Array(24) as _, i}<p>Example task {i + 1}</p>{/each}
	</section>
</HubPagesShell>

<style>
	section {
		display: grid;
		gap: var(--hx-space-16);
	}
	#example {
		padding: var(--hx-space-16);
		border: none;
		border-radius: var(--hx-radius-large);
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-gold-ink);
		font: inherit;
	}
</style>
