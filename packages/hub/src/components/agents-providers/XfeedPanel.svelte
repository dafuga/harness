<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_mapg2fnmdv -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import Notice from '$shared/explorer-ui/explorer-kit/Notice.svelte';
	import Pill from '$shared/explorer-ui/explorer-kit/Pill.svelte';
	import type {
		XFeedSnapshot,
		XFeedSource
	} from '../../../../../src/services/agents-providers/x-feed-service/xFeed.types';

	let {
		mock,
		snapshot,
		error
	}: {
		mock: boolean;
		snapshot?: XFeedSnapshot;
		error?: string;
	} = $props();

	let pending = $state(false);
	const submit: SubmitFunction = () => {
		pending = true;
		return async ({ update }) => {
			try {
				await update({ reset: false });
			} finally {
				pending = false;
			}
		};
	};

	const sources: Record<XFeedSource, string> = {
		following: 'Following',
		forYou: 'For You',
		mentions: 'Mentions',
		bookmarks: 'Bookmarks',
		list: 'List posts'
	};
</script>

<hx-section class="x-feed" aria-labelledby="x-feed-title">
	<hx-div class="x-feed-heading">
		<hx-h1 id="x-feed-title">X feed</hx-h1>
		{#if mock}<Pill>MOCK</Pill>{/if}
	</hx-div>
	{#if mock}
		<hx-form
			method="POST"
			class="x-feed-sources"
			aria-label="Read an X feed"
			aria-busy={pending}
			use:enhance={submit}
		>
			{#each Object.entries(sources) as [source, label] (source)}
				<hx-button type="submit" disabled={pending} name="source" value={source}>{label}</hx-button>
			{/each}
		</hx-form>
		{#if pending}
			<Notice role="status">Reading X feed…</Notice>
		{:else if error}
			<Notice as="div" role="alert">{error}</Notice>
		{:else if snapshot}
			<hx-section class="x-feed-results" aria-label={sources[snapshot.source]}>
				<hx-h2>{sources[snapshot.source]}</hx-h2>
				{#if snapshot.posts.length === 0}
					<Notice>No posts returned.</Notice>
				{:else}
					<hx-ul class="x-feed-posts">
						{#each snapshot.posts as post (post.id)}
							<hx-li class="x-feed-post">
								<hx-a
									href={`https://x.com/${post.author}/status/${post.id}`}
									target="_blank"
									rel="noopener noreferrer">{post.name} (@{post.author})</hx-a
								>
								<hx-p>{post.text}</hx-p>
							</hx-li>
						{/each}
					</hx-ul>
				{/if}
			</hx-section>
		{/if}
	{:else}
		<Notice>X feed is unavailable.</Notice>
	{/if}
</hx-section>

<style>
	.x-feed {
		display: grid;
		gap: var(--hx-space-24);
		width: min(100%, 592px);
		margin: 0 auto;
		overflow-wrap: anywhere;
	}
	.x-feed-heading,
	.x-feed-sources {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-12);
	}
	.x-feed-results,
	.x-feed-posts,
	.x-feed-post {
		display: grid;
		gap: var(--hx-space-12);
	}
	h1,
	h2,
	p,
	ul {
		margin: 0;
	}
	.x-feed-posts {
		list-style: none;
		padding: 0;
	}
	.x-feed-post {
		padding: var(--hx-space-16) 0;
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
	}
</style>
