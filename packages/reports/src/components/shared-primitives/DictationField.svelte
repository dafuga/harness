<!-- @harness-tier molecule -->
<!-- @harness-atoms ./atoms -->
<!-- @harness-uid u_hs33j6tzqd -->
<script lang="ts" module>
	let stopCurrent: (() => void) | undefined;
</script>

<script lang="ts">
	import { onDestroy } from 'svelte';
	import type { DictationFieldProps } from './DictationField.types';
	import { startDictation } from './dictation-button/startDictation';
	import type { WritingField } from './dictation-button/dictation.types';
	import { writeTranscript } from './dictation-button/writeTranscript';

	let { children, disabled = false }: DictationFieldProps = $props();
	let container: HTMLDivElement;
	let phase = $state<'idle' | 'starting' | 'listening'>('idle');
	let status = $state('');
	let cancel: (() => void) | undefined;

	function stop() {
		const dispose = cancel;
		cancel = undefined;
		if (stopCurrent === stop) stopCurrent = undefined;
		phase = 'idle';
		status = '';
		dispose?.();
	}

	function listen(field: WritingField) {
		const base = field.value;
		const start = field.selectionStart ?? base.length;
		const end = field.selectionEnd ?? base.length;
		let last = base;
		let writing = false;
		const listeners = new AbortController();
		const options = { signal: listeners.signal };
		field.addEventListener(
			'input',
			() => {
				if (!writing) stop();
			},
			options
		);
		field.form?.addEventListener('submit', stop, { ...options, capture: true });
		window.addEventListener('pagehide', stop, options);
		const close = startDictation({
			started: () => (phase = 'listening'),
			result: (transcript) => {
				if (field.value !== last || field.disabled || field.readOnly || !field.isConnected) {
					stop();
					return;
				}
				writing = true;
				last = writeTranscript(field, base.slice(0, start), base.slice(end), transcript);
				writing = false;
			},
			ended: (message) => {
				stop();
				status = message ?? '';
			}
		});
		if (phase === 'idle') {
			listeners.abort();
			close();
			return;
		}
		cancel = () => {
			listeners.abort();
			close();
		};
	}

	function toggle() {
		if (phase !== 'idle') {
			stop();
			return;
		}
		const field = container.querySelector<WritingField>('input, textarea');
		if (!field || field.matches(':disabled, [readonly]')) return;
		stopCurrent?.();
		stopCurrent = stop;
		status = '';
		phase = 'starting';
		listen(field);
	}

	$effect(() => {
		if (disabled) stop();
	});
	onDestroy(stop);
</script>

<hx-div class="dictation-field" bind:this={container}>
	{@render children()}
	<hx-button
		type="button"
		class="dictation-mic"
		aria-label={phase === 'idle' ? 'Start dictation' : 'Stop dictation'}
		aria-pressed={phase !== 'idle'}
		{disabled}
		onpointerdown={(event) => {
			const active = document.activeElement;
			if (active?.matches('input, textarea') && container.contains(active)) event.preventDefault();
		}}
		onclick={toggle}
	>
		<hx-svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
			{#if phase === 'idle'}
				<hx-svg-path
					d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3ZM5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-3 0h6"
				/>
			{:else}
				<hx-svg-path d="M7 7h10v10H7z" />
			{/if}
		</hx-svg>
	</hx-button>
	<hx-span class="dictation-status" role="status" hidden={phase === 'idle' && !status}>
		{phase === 'starting' ? 'Starting dictation…' : phase === 'listening' ? 'Listening…' : status}
	</hx-span>
</hx-div>

<style>
	.dictation-field {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: var(--hx-space-4);
		align-items: start;
		min-inline-size: 0;
		flex: 1;
	}
	.dictation-field :global(:is(input, textarea)) {
		box-sizing: border-box;
		inline-size: 100%;
		min-inline-size: 0;
	}
	.dictation-field:has(> :global(label)) .dictation-mic {
		align-self: end;
	}
	.dictation-field:has(:global(:is(input, textarea):is(:disabled, [readonly]))) {
		grid-template-columns: minmax(0, 1fr);
	}
	.dictation-field:has(:global(:is(input, textarea):is(:disabled, [readonly]))) .dictation-mic {
		display: none;
	}
	.dictation-mic {
		display: grid;
		place-items: center;
		inline-size: var(--hx-space-44);
		block-size: var(--hx-space-44);
		padding: 0;
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
	}
	.dictation-mic[aria-pressed='true'] {
		border-color: var(--hx-color-text);
		background: var(--hx-color-surface-raised);
	}
	.dictation-mic svg {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.dictation-status {
		grid-column: 1 / -1;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
	}
</style>
