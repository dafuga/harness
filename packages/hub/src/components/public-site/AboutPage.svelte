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
		--hx-color-surface: #212121;
		--hx-color-surface-raised: #212121;
		--hx-color-background: #191919;
		--hx-color-text: #f5f4f1;
		--hx-color-text-muted: #a3a19a;
		--hx-color-border: #31312e;
		box-sizing: border-box;
		width: 100%;
		min-height: 100dvh;
		margin: 0;
		padding: 40px max(16px, calc((100% - 760px) / 2)) 60px;
		gap: 14px;
		align-items: center;
		text-align: center;
		background: var(--hx-color-background);
	}
	:global(:root[data-theme='light']) main {
		--hx-color-surface: #f1f0ed;
		--hx-color-surface-raised: #f1f0ed;
		--hx-color-background: #fbfaf8;
		--hx-color-text: #191919;
		--hx-color-text-muted: #65645e;
		--hx-color-border: #dedcd6;
	}
	.about-mark {
		display: block;
		width: 60px;
		height: 60px;
	}
	.about-lede {
		line-height: 20px;
	}
	/* The prototype's public list: a ruled heading and a size up from the app's rows. */
	main :global(.oh-group-head) {
		margin: 0;
		padding-bottom: 8px;
		border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
	}
	main :global(.oh-group .t) {
		line-height: 1.45;
	}
	main :global(.oh-group strong) {
		font-size: 15px;
	}
	main :global(.oh-group .sub) {
		font-size: 14px;
		line-height: 1.45;
	}
	h1 {
		margin: 0;
		font-size: 25px;
		line-height: 1.2;
		letter-spacing: normal;
	}
	.about-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 8px;
	}
	.about-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 36px;
		padding: 0 15px;
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
		font-size: 13.5px;
		font-weight: 600;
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
	main :global([data-part='ListGroup']),
	main :global([data-part='EmptyMessage']) {
		align-self: stretch;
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
