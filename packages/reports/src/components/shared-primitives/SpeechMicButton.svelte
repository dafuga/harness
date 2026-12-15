<!-- @harness-tier organism -->
<!-- @harness-atoms ./atoms -->
<!-- @harness-uid u_30s224mic1 -->
<!-- @harness-uid u_ryqxjlrni7 -->
<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import HarnessIcon from '../explorer-ui/HarnessIcon.svelte';
	import {
		fetchDictationStatus,
		startSpeechDictation
	} from '../../lib/projects-sessions/speechDictation';
	import type {
		SpeechDictationMeta,
		SpeechDictationOptions
	} from '../../lib/projects-sessions/speechDictation.types';

	let {
		disabled = false,
		label = 'Dictate',
		options = {},
		onTranscript,
		onStatus
	}: {
		disabled?: boolean;
		label?: string;
		options?: SpeechDictationOptions;
		onTranscript: (text: string, meta: SpeechDictationMeta) => void;
		onStatus?: (message: string) => void;
	} = $props();

	let phase = $state<'idle' | 'recording' | 'transcribing'>('idle');
	let mock = $state(false);
	let stopRecording: (() => void) | null = null;

	onMount(() => {
		void fetchDictationStatus(options).then((status) => {
			if (status.available && status.mock) mock = true;
		});
	});

	onDestroy(() => {
		stopRecording?.();
		stopRecording = null;
	});

	function toggle() {
		if (disabled || phase === 'transcribing') return;
		if (phase === 'recording') {
			stopRecording?.();
			stopRecording = null;
			return;
		}
		onStatus?.('Listening…');
		stopRecording = startSpeechDictation(
			{
				onRecording: () => {
					phase = 'recording';
					onStatus?.(mock ? 'Listening (MOCK)…' : 'Listening…');
				},
				onTranscribing: () => {
					phase = 'transcribing';
					onStatus?.(mock ? 'Transcribing (MOCK)…' : 'Transcribing…');
				},
				onTranscript: (text, meta) => {
					if (meta.mock) mock = true;
					onTranscript(text, meta);
				},
				onDone: (error) => {
					phase = 'idle';
					stopRecording = null;
					onStatus?.(error ?? '');
				}
			},
			options
		);
	}

	const buttonLabel = $derived(
		phase === 'recording' ? 'Stop dictation' : phase === 'transcribing' ? 'Transcribing…' : label
	);
</script>

<hx-span class="hx-mic-wrap" data-speech-state={phase} data-speech-mock={mock ? 'true' : undefined}>
	<hx-button
		type="button"
		class="hx-mic-btn"
		aria-label={buttonLabel}
		aria-pressed={phase === 'recording'}
		disabled={disabled || phase === 'transcribing'}
		onclick={toggle}
	>
		<HarnessIcon name={phase === 'recording' ? 'stop' : 'mic'} size={18} />
	</hx-button>
	{#if mock}
		<hx-span class="hx-mic-mock" aria-label="Mock speech mode">MOCK</hx-span>
	{/if}
</hx-span>

<style>
	.hx-mic-wrap {
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-4);
		flex: none;
	}
	.hx-mic-btn {
		display: inline-grid;
		place-items: center;
		min-width: 44px;
		min-height: 44px;
		padding: 0;
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-compact);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		cursor: pointer;
	}
	.hx-mic-wrap[data-speech-state='recording'] .hx-mic-btn {
		border-color: var(--hx-color-primary);
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary);
	}
	.hx-mic-btn:disabled {
		opacity: var(--hx-opacity-half);
		cursor: default;
	}
	.hx-mic-mock {
		padding: var(--hx-space-2) var(--hx-space-4);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-compact);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-2xs);
		font-weight: var(--hx-style-weight-semibold);
		line-height: 1;
	}
</style>
