<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	import type { CommitBadgeProps } from './commitBuild.types';
	import {
		formatCommitMeta,
		formatCommitState,
		safeExternalUrl,
		shortSha
	} from './commitBuildFormat';
	import './CommitBadge.css';

	let { commit, stateInfo, variant = 'full', onOpenHistory, onOpenPr }: CommitBadgeProps = $props();

	const sha = $derived(shortSha(commit.sha));
	const state = $derived(formatCommitState(stateInfo));
	const meta = $derived(formatCommitMeta(commit));
	const prNumber = $derived(stateInfo.prNumber ?? commit.prNumber ?? null);
	const prHref = $derived(safeExternalUrl(stateInfo.prUrl ?? commit.prUrl));
	const titleText = $derived(`${sha} · ${commit.message} · ${state.label}`);
</script>

{#if variant === 'compact'}
	<hx-span
		class="cb-mini cb-compact"
		data-part="CommitBadge"
		data-harness-component="commit-badge"
		data-variant="compact"
		data-tone={state.tone}
		title={titleText}
	>
		<hx-i class="cb-dot" data-tone={state.tone} aria-hidden="true"></hx-i>
		<hx-code class="cb-sha">{sha}</hx-code>
	</hx-span>
{:else if variant === 'mini'}
	<hx-span
		class="cb-mini"
		data-part="CommitBadge"
		data-harness-component="commit-badge"
		data-variant="mini"
		data-tone={state.tone}
		title={titleText}
	>
		<hx-code class="cb-sha">{sha}</hx-code>
		<hx-span class="cb-pill-wrap" data-tone={state.tone}>
			<Pill variant="compact" tone={state.tone} state={stateInfo.state}>{state.compactLabel}</Pill>
		</hx-span>
	</hx-span>
{:else}
	<hx-div
		class="cb-box"
		data-part="CommitBadge"
		data-harness-component="commit-badge"
		data-variant="full"
		data-tone={state.tone}
	>
		<hx-div class="cb-row cb-nowrap">
			<hx-code class="cb-sha">{sha}</hx-code>
			{#if onOpenHistory}
				<hx-button
					type="button"
					class="cb-msg-btn"
					title={commit.message}
					onclick={() => onOpenHistory?.()}
				>
					<hx-strong class="cb-msg">{commit.message}</hx-strong>
				</hx-button>
			{:else}
				<hx-strong class="cb-msg" title={commit.message}>{commit.message}</hx-strong>
			{/if}
		</hx-div>
		<hx-div class="cb-row">
			<hx-span class="cb-meta">{meta}</hx-span>
			<hx-span class="cb-spacer"></hx-span>
			<hx-span class="cb-pill-wrap" data-tone={state.tone}>
				<Pill variant="compact" tone={state.tone} state={stateInfo.state}>{state.label}</Pill>
			</hx-span>
			{#if prNumber && prHref}
				<hx-a
					class="cb-link"
					href={prHref}
					target="_blank"
					rel="noopener noreferrer"
					onclick={() => onOpenPr?.(prNumber)}>PR #{prNumber}</hx-a
				>
			{:else if prNumber && onOpenPr}
				<hx-button type="button" class="cb-link cb-link-btn" onclick={() => onOpenPr?.(prNumber)}
					>PR #{prNumber}</hx-button
				>
			{:else if prNumber}
				<hx-span class="cb-pr-plain">PR #{prNumber}</hx-span>
			{/if}
		</hx-div>
	</hx-div>
{/if}
