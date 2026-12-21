<!-- @harness-tier organism -->
<!-- @harness-atoms ../shared-primitives/atoms -->
<!-- @harness-uid u_4abq62c4d3 -->
<script lang="ts">
	import { reviewPacket, saveReference } from './hub-home/CompareView';
	import type { VisualReview } from './hub-home/CompareView.types';
	let dialog = $state<HTMLDialogElement>();
	let rows = $state.raw<VisualReview[]>([]);
	let selected = $state<string[]>([]);
	let busy = $state(false);
	let message = $state('');
	async function load(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file || busy) return;
		busy = true;
		rows = [];
		selected = [];
		message = '';
		try {
			if (file.size > 120000000) throw Error();
			rows = reviewPacket(JSON.parse(await file.text())).sort(
				(a, b) => Number(b.build!.match >= 90) - Number(a.build!.match >= 90)
			);
			selected = rows.filter((row) => row.build!.match >= 90).map((row) => row.key);
		} catch {
			message = 'Choose a valid screenshot review JSON file from one prototype version.';
		} finally {
			busy = false;
		}
	}
	async function save(action: 'approve' | 'reject') {
		if (busy || !selected.length) return;
		busy = true;
		const queue = rows.filter((row) => selected.includes(row.key));
		const total = queue.length;
		const done = new Set<string>();
		async function worker() {
			for (let row = queue.shift(); row; row = queue.shift()) {
				if (await saveReference(row, action).catch(() => false)) done.add(row.key);
				message = 'Saved ' + done.size + ' of ' + total;
			}
		}
		await Promise.all(Array.from({ length: 4 }, worker));
		rows = rows.filter((row) => !done.has(row.key));
		selected = selected.filter((key) => !done.has(key));
		if (selected.length) message += ' · Check remaining decisions for conflicts before retrying.';
		busy = false;
	}
</script>

<hx-button type="button" class="cv-chip" onclick={() => dialog?.showModal()}>Review batch</hx-button
>
<hx-dialog
	bind:this={dialog}
	class="batch"
	aria-label="Review page references"
	data-harness-component="compare-batch"
>
	<hx-div class="controls">
		<hx-label>Open review <hx-input-file accept=".json" disabled={busy} onchange={load} /></hx-label
		>
		<hx-button
			type="button"
			class="btn pri"
			disabled={busy || !selected.length}
			onclick={() => save('approve')}>Approve {selected.length} build references</hx-button
		>
		<hx-button
			type="button"
			class="btn"
			disabled={busy || !selected.length}
			onclick={() => save('reject')}>Reject selected</hx-button
		>
		<hx-button type="button" class="btn" onclick={() => dialog?.close()}>Close</hx-button>
		<hx-span role="status">{message}</hx-span>
	</hx-div>
	{#if rows.length}
		<hx-p
			>{rows[0]?.version} · {rows.length} captures. Only scores of 90% or higher can be selected. Review
			the prototype, build and difference before saving.</hx-p
		>
		<hx-div class="cards">
			{#each rows as row (row.key)}
				<hx-section>
					<hx-button
						type="button"
						class="btn"
						disabled={busy || row.build!.match < 90}
						aria-pressed={selected.includes(row.key)}
						onclick={() =>
							(selected = selected.includes(row.key)
								? selected.filter((k) => k !== row.key)
								: [...selected, row.key])}
					>
						{selected.includes(row.key)
							? '✓ Selected'
							: row.build!.match < 90
								? 'Below target'
								: 'Skipped'} · {row.build!.match.toFixed(2)}%
					</hx-button>
					<hx-p>{row.id}</hx-p>
					<hx-div class="images">
						{#each [['Prototype', row.reference], ['Build', row.actual], ['Difference', row.diff]] as pair}
							<hx-div
								>{pair[0]}<hx-img
									loading="lazy"
									alt={pair[0]}
									src={'data:image/png;base64,' + pair[1]}
								/></hx-div
							>
						{/each}
					</hx-div>
				</hx-section>
			{/each}
		</hx-div>
	{/if}
</hx-dialog>

<style>
	.batch {
		width: 94vw;
		max-height: 92dvh;
		overflow: auto;
		background: var(--hx-color-surface);
		color: inherit;
		border: 0;
		border-radius: var(--hx-radius-xlarge);
	}
	.controls {
		position: sticky;
		top: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--hx-space-12);
		align-items: center;
		background: var(--hx-color-surface);
		padding: var(--hx-space-12);
	}
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr));
		gap: var(--hx-space-20);
	}
	.images {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: var(--hx-space-8);
	}
	.images :global(img) {
		display: block;
		width: 100%;
	}
</style>
