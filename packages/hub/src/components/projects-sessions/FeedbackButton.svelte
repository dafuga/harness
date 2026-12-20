<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import FeedbackDialog from '../../built/components/feedback/FeedbackDialog.svelte';
	import { feedbackSender } from '../../lib/factories/FeedbackFactory';
	import type { FeedbackSubmission } from '../../built/components/feedback/FeedbackWidget.types';
	import { tick } from 'svelte';
	let {
		page = '/settings',
		submit = feedbackSender(),
		sent
	}: {
		page?: string;
		submit?: (draft: FeedbackSubmission) => Promise<void>;
		sent?: () => void;
	} = $props();
	let opened = $state(false);
	let trigger: HTMLButtonElement;
	let safePage = $derived('/' + (page.split(/[?#]/)[0].split('/')[1] || ''));
	async function close() {
		opened = false;
		await tick();
		trigger?.focus();
	}
	async function save(draft: FeedbackSubmission) {
		await submit(draft);
		sent?.();
	}
</script>

<hx-section class="feedback" data-harness-component="feedback-button">
	<hx-div
		><hx-strong>Something wrong or missing?</hx-strong>
		<hx-p>Your agent saves it as a task.</hx-p></hx-div
	>
	<hx-button type="button" bind:this={trigger} onclick={() => (opened = true)}
		>Send feedback</hx-button
	>
</hx-section>
{#if opened}
	<FeedbackDialog
		route={safePage}
		viewportWidth={window.innerWidth}
		onSubmit={save}
		onClose={close}
	/>
{/if}

<style>
	.feedback {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
		padding: 16px;
		border-radius: 16px;
		background: #212121;
		color: #f5f4f1;
		border: 1px solid #31312e;
	}
	p {
		margin: 4px 0 0;
		color: #a3a19a;
	}
	button {
		background: #2a2a28;
		color: inherit;
		min-height: 44px;
		padding: 0 14px;
		border: 1px solid #31312e;
		border-radius: 24px;
		cursor: pointer;
	}
	:global(:root[data-theme='light']) .feedback {
		background: #f1f0ed;
		color: #191919;
		border-color: #dedcd6;
	}
	:global(:root[data-theme='light']) p {
		color: #65645e;
	}
	:global(:root[data-theme='light']) button {
		background: #fbfaf8;
		border-color: #dedcd6;
	}
</style>
