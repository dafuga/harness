<!-- @harness-tier molecule -->
<!-- @harness-atoms ./atoms -->
<!-- @harness-uid u_hid7yqp47b -->
<script lang="ts">
	import { onDestroy, type Snippet } from 'svelte';
	import { dictationInput } from './dictation/dictationInput.svelte';
	import type { SpeechField } from './dictation/dictation.types';

	let { children, grow = false }: { children: Snippet; grow?: boolean } = $props();
	let container: HTMLSpanElement;
	const dictation = dictationInput();
	const active = $derived(dictation.phase !== 'idle');
	const status = $derived(
		dictation.message ||
			(
				{
					idle: '',
					starting: 'Starting microphone…',
					listening: 'Listening…',
					finishing: 'Finishing…'
				} as const
			)[dictation.phase]
	);
	const id = $props.id();
	onDestroy(dictation.cancel);

	function toggle() {
		const field = container.querySelector<SpeechField>('input, textarea');
		if (field && !field.matches(':disabled, [readonly]')) dictation.toggle(field, container);
	}
</script>

<svelte:window
	onpagehide={dictation.cancel}
	onkeydowncapture={(event) => {
		if (active && event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			dictation.cancel();
		}
	}}
/>
<svelte:document
	onvisibilitychange={() => {
		if (document.hidden) dictation.cancel();
	}}
/>
<hx-span class="dictation-field" class:grow bind:this={container}>
	{@render children()}
	<hx-button
		class="dictation-toggle"
		type="button"
		aria-label={active ? 'Stop dictation' : 'Start dictation'}
		aria-pressed={active}
		aria-describedby={id}
		title={active ? 'Stop dictation' : 'Start dictation'}
		onpointerdown={(event) => event.preventDefault()}
		onclick={toggle}
	>
		<hx-svg
			width="18"
			height="18"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			{#if active}
				<hx-svg-rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
			{:else}
				<hx-svg-rect x="9" y="2" width="6" height="13" rx="3" />
				<hx-svg-path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3" />
			{/if}
		</hx-svg>
	</hx-button>
	<hx-span {id} class="dictation-status" role="status" aria-live="polite">{status}</hx-span>
</hx-span>

<style>
	.dictation-field {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: end;
		gap: 0 var(--hx-space-4);
		min-width: 0;
	}
	.dictation-field.grow {
		flex: 1 1 0;
	}
	.dictation-field :global(:is(input, textarea)) {
		width: 100%;
		min-width: 0;
		box-sizing: border-box;
	}
	.dictation-field:has(:global(:is(input, textarea):is(:disabled, [readonly]))) {
		grid-template-columns: minmax(0, 1fr);
	}
	.dictation-field:has(:global(:is(input, textarea):is(:disabled, [readonly]))) .dictation-toggle {
		display: none;
	}
	.dictation-toggle {
		display: inline-grid;
		place-items: center;
		min-width: var(--hx-space-44);
		min-height: var(--hx-space-44);
		padding: 0;
		border: 0;
		border-radius: var(--hx-radius-small);
		background: transparent;
		color: var(--hx-color-text-muted);
		cursor: pointer;
	}
	.dictation-toggle:hover,
	.dictation-toggle[aria-pressed='true'] {
		color: var(--hx-color-text);
		background: var(--hx-color-surface-raised);
	}
	.dictation-status {
		grid-column: 1 / -1;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-sm);
	}
	.dictation-status:not(:empty) {
		margin-top: var(--hx-space-4);
	}
</style>
