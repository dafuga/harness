<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import EmptyMessage from '$reports/components/projects-sessions/hub-home/EmptyMessage.svelte';
	import ListGroup from '$reports/components/projects-sessions/hub-home/ListGroup.svelte';
	import ListRow from '$reports/components/projects-sessions/hub-home/ListRow.svelte';
	import '$reports/lib/styles/hub-home/opus-home.css';
	/** The public front door. `download` is null until the Hub serves the Mac build. */
	let {
		state = 'default',
		download = null,
		ios = null,
		enter,
		entry = 'Sign in',
		retry
	}: {
		state?: 'default' | 'loading' | 'unavailable';
		download?: string | null;
		ios?: string | null;
		enter: string;
		entry?: string;
		retry?: () => void;
	} = $props();
	const groups = [
		{
			title: 'How it works',
			rows: [
				['Say what you want', 'An agent writes the plan as small parts.'],
				['Agents build the parts', 'Each part has its own contract and tests.'],
				['Check the proof', 'Pictures and test results come with every change.']
			]
		},
		{
			title: 'What you get',
			rows: [
				['One list of tasks', 'Work and personal, on every device.'],
				['Your own computers', 'Agents run where your projects are.'],
				['Approvals stay with you', 'Agents never see your passwords.']
			]
		}
	];
</script>

<hx-main class="oh-page about" data-part="AboutPage">
	<hx-img class="about-mark" src="/favicon.svg" alt="" width="60" height="60" />
	<hx-h1>Harness Hub</hx-h1>
	<hx-p class="about-lede">Build software with agents, and see what each one did and why.</hx-p>
	{#if state === 'loading'}
		<EmptyMessage kind="loading" text="Loading…" />
	{:else if state === 'unavailable'}
		<EmptyMessage
			kind="error"
			title="This page could not load"
			text="Check your connection."
			{retry}
		/>
	{:else}
		<hx-div class="about-actions">
			{#if download}
				<hx-a class="about-button primary" href={download} download data-sveltekit-reload
					>Download for Mac</hx-a
				>
			{:else}<hx-span class="about-button pending">Mac app coming soon</hx-span>{/if}
			<hx-a class="about-button" href={enter} data-sveltekit-reload>{entry}</hx-a>
		</hx-div>
		{#if ios}<hx-a class="about-button" href={ios}>Get the iPhone app</hx-a>
		{:else}<hx-p class="about-lede">iPhone app: coming soon.</hx-p>{/if}
		{#each groups as group (group.title)}
			<ListGroup title={group.title}>
				{#each group.rows as [title, quietLine] (title)}<ListRow {title} {quietLine} />{/each}
			</ListGroup>
		{/each}
	{/if}
</hx-main>

<style>
	/* The Hub shell's own palette: this page is outside the shell. */
	main {
		--hx-color-surface: var(--hx-color-hub-surface);
		--hx-color-surface-raised: var(--hx-color-hub-surface);
		--hx-color-background: var(--hx-color-hub-background);
		--hx-color-text: var(--hx-color-hub-text);
		--hx-color-text-muted: var(--hx-color-hub-text-quiet);
		--hx-color-border: var(--hx-color-hub-line);
		box-sizing: border-box;
		width: 100%;
		min-height: 100dvh;
		margin: 0;
		padding: var(--hx-space-40) var(--hx-space-16) calc(var(--hx-space-40) + var(--hx-space-20));
		gap: var(--hx-space-14);
		align-items: center;
		text-align: center;
		background: var(--hx-color-background);
	}
	.about-mark {
		display: block;
		width: 60px;
		height: 60px;
	}
	.about-lede {
		line-height: var(--hx-style-leading-tab);
	}
	/* The prototype's public list: a ruled heading and a size up from the app's rows. */
	main :global(.oh-group-head) {
		margin: 0;
		padding-bottom: var(--hx-space-8);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
	}
	main :global(.oh-group .t) {
		line-height: var(--hx-style-leading-copy);
	}
	main :global(.oh-group strong) {
		font-size: var(--hx-type-size-md);
	}
	main :global(.oh-group .sub) {
		font-size: var(--hx-type-size-sm);
		line-height: var(--hx-style-leading-copy);
	}
	h1 {
		margin: 0;
		font-size: var(--hx-type-size-page-title);
		line-height: var(--hx-style-leading-tight);
		letter-spacing: var(--hx-style-tracking-normal);
	}
	.about-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--hx-space-8);
	}
	.about-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 36px;
		padding: 0 var(--hx-space-15);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-compact-plus);
		font-weight: var(--hx-style-weight-semibold);
		text-decoration: none;
	}
	.about-button.primary {
		border-color: var(--hx-color-primary);
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
	}
	.about-button.pending {
		color: var(--hx-color-text-muted);
	}
	main > :global(*) {
		box-sizing: border-box;
		max-width: 760px;
	}
	main :global([data-part='ListGroup']),
	main :global([data-part='EmptyMessage']) {
		width: 100%;
		text-align: left;
	}
	main :global([data-part='EmptyMessage']) {
		text-align: center;
	}
	@media (max-width: 600px) {
		.about-button {
			min-height: 42px;
		}
	}
</style>
