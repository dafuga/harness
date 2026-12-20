<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import {
		readProjectApps,
		readProjectAppComments,
		submitProjectAppComment
	} from '$reports/lib/projects-sessions/hub-home/appViewerAdapter';
	import { previewFetcher, usePreview } from '$reports/lib/projects-sessions/hub-home/nativeProjectPreview';
	import type { AppCommentsLoadOptions } from '$reports/lib/projects-sessions/hub-home/appViewerAdapter.types';
	import type { AppEnvironmentComments } from './AppPage.types';
	import MessageBox from './MessageBox.svelte';
	import CommentBadge from './CommentBadge.svelte';
	import { untrack } from 'svelte';
	let {
		projectId,
		partId,
		body,
		initial = false,
		allowedHosts
	}: {
		projectId: string;
		partId: string;
		body?: HTMLElement;
		initial?: boolean;
		allowedHosts?: readonly string[];
	} = $props();
	const native = usePreview();
	let picking = $state(untrack(() => initial));
	let target = $state('');
	let draft = $state('');
	let sending = $state(false);
	let error = $state('');
	let status = $state('');
	let scope = $state.raw<AppCommentsLoadOptions>();
	let comments = $state.raw<AppEnvironmentComments>();
	let show = $state(false);
	let refresh = $state(0);
	let previous = '',
		key = '';
	$effect(() => {
		const fetcher = previewFetcher(native(), projectId);
		const req = { projectId, allowedHosts, fetcher };
		const part = partId;
		let active = true;
		refresh;
		scope = undefined;
		comments = undefined;
		readProjectApps(req)
			.then(async (result) => {
				if (!active || !result.ok) return;
				const environment = result.environments.find((e) => e.id === result.selectedEnvironmentId);
				if (!environment) return;
				const selected = {
					...req,
					environment,
					revision: result.revision,
					partId: part,
					pageId: 'ProjectsPage'
				};
				const list = await readProjectAppComments(selected);
				if (active && list.ok) {
					scope = selected;
					comments = list.comments;
				}
			})
			.catch(() => {
				if (active) scope = undefined;
			});
		return () => {
			active = false;
		};
	});
	$effect(() => {
		const area = body;
		if (!picking || target || !area) return;
		function select(e: MouseEvent) {
			if (!(e.target instanceof Element)) return;
			e.preventDefault();
			e.stopPropagation();
			const image = e.target.closest('img');
			if (image) {
				const b = image.getBoundingClientRect();
				target =
					'Picture (' +
					Math.round((100 * (e.clientX - b.x)) / b.width) +
					'%, ' +
					Math.round((100 * (e.clientY - b.y)) / b.height) +
					'%)';
			} else
				target = (e.target.closest('p,li,h3,button,dd,dt,span')?.textContent?.trim() || 'Whole item').slice(
					0,
					120
				);
		}
		area.addEventListener('click', select, true);
		return () => area.removeEventListener('click', select, true);
	});
	async function send() {
		if (!scope || sending || !target || !draft.trim()) return;
		const { environment } = scope;
		const text = target + ' — ' + draft.trim();
		const signature = JSON.stringify([
			projectId,
			partId,
			scope.revision,
			environment.id,
			environment.version,
			text
		]);
		if (previous !== signature) {
			key = crypto.randomUUID();
			previous = signature;
		}
		sending = true;
		error = '';
		try {
			await submitProjectAppComment({
				...scope,
				submission: {
					projectId,
					part: partId,
					page: 'ProjectsPage',
					requestId: key,
					text,
					environmentId: environment.id,
					version: environment.version,
					sendToSession: true
				}
			});
			previous = '';
			picking = false;
			draft = '';
			target = '';
			status = 'Sent to session';
			refresh++;
		} catch {
			error = 'Delivery unconfirmed. Try again.';
		} finally {
			sending = false;
		}
	}
</script>

<hx-div data-part="SpotPicker">
	{#if show}
		{#each comments?.messages ?? [] as m (m.id)}<hx-p>{m.text}</hx-p>{/each}
	{/if}
	<hx-div class="pf-row">
		<CommentBadge count={comments?.openCount ?? 0} open={() => (show = !show)} />
		{#if !picking}<hx-button
				type="button"
				onclick={() => {
					picking = true;
					status = '';
				}}>Comment</hx-button
			>
		{:else}
			{#if !target}
				<hx-span role="status"
					><hx-strong>Tap what you want to change</hx-strong> On the picture or any line above</hx-span
				>
				<hx-button type="button" onclick={() => (target = 'Whole item')}>Whole item</hx-button>
			{:else}
				<hx-strong>{target}</hx-strong>
				<hx-button type="button" disabled={sending} onclick={() => (target = '')}>Pick again</hx-button>
			{/if}
			<hx-button
				type="button"
				disabled={sending}
				onclick={() => {
					picking = false;
					target = '';
					error = '';
				}}>Cancel</hx-button
			>
		{/if}
	</hx-div>
	{#if target}
		<MessageBox
			bind:value={draft}
			label="What should change?"
			placeholder="What should change?"
			action="Send to session"
			{send}
			{sending}
			maxlength={3800}
			disabled={!scope}
			error={error || (!scope ? 'Comments unavailable.' : '')}
		/>
	{/if}
	{#if status}<hx-p role="status">{status}</hx-p>{/if}
</hx-div>
