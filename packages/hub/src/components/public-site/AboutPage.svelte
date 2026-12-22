<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import BrandMark from '$shared/BrandMark.svelte';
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
	<hx-span class="about-mark"><BrandMark /></hx-span>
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
	main {
		box-sizing: border-box;
		width: min(100%, 792px);
		min-height: 100dvh;
		margin: 0 auto;
		padding: 40px 16px 60px;
		gap: 14px;
		align-items: center;
		text-align: center;
	}
	span.about-mark {
		display: block;
		width: 60px;
		height: 60px;
	}
	h1 {
		margin: 0;
		font-size: 25px;
		line-height: 1.2;
		letter-spacing: -0.02em;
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
</style>
