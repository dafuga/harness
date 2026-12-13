<script lang="ts">
	import './HubTaskDetailPage.css';
	import type { HubTaskDetailPageProps } from './HubTaskDetailPage.types';

	let {
		openChat,
		statusRunning = 'Running',
		allNineLabelsAreVisibleNextILlCheckTheSpacingAroundEachOneCurrentWork = 'Checking navigation at 768px',
		allNineLabelsAreVisibleNextILlCheckTheSpacingAroundEachOneLatestNote = 'All nine labels are visible. Next I’ll check the spacing around each one.'
	}: HubTaskDetailPageProps = $props();
</script>

<main class="ny hub-task-detail-page" aria-labelledby="ny-title">
	<div class="ny-wrap">
		<a id="pg-tasks" aria-label="Tasks" class="ny-back" href="/tasks">
			<svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
				><path d="m15 18-6-6 6-6M9 12h11" /></svg
			>Tasks
		</a>
		<div class="ny-task-heading">
			<div class="ny-project-identity">
				<span class="ny-glyph ny-glyph--mark">
					<svg
						data-brand-mark="modular-h"
						aria-hidden="true"
						fill="currentColor"
						width="22"
						height="22"
						viewBox="0 0 32 32"
					>
						<rect x="0" y="0" width="10" height="10" />
						<rect x="22" y="0" width="10" height="10" />
						<rect x="11" y="11" width="10" height="10" />
						<rect x="0" y="22" width="10" height="10" />
						<rect x="22" y="22" width="10" height="10" />
					</svg>
				</span>
				<div>
					<span class="ny-eyebrow">Harness</span>
					<h1 id="ny-title">Check tablet layout</h1>
				</div>
			</div>
			<span class="ny-status" data-field="statusRunning"><i></i>{statusRunning}</span>
		</div>
		<article class="hx-card ny-task-card" aria-label="Task details">
			<div class="ny-task-facts">
				<span class="ny-avatar" aria-hidden="true">A</span>
				<div>
					<span class="ny-label">Agent</span>
					<strong>Astra</strong>
				</div>
				<span class="ny-task-start">
					<span class="ny-label">Started</span>
					<strong>09:20 Lisbon</strong>
				</span>
			</div>
			<div class="ny-current-work">
				<span class="ny-label">Current work</span>
				<h2 data-field="allNineLabelsAreVisibleNextILlCheckTheSpacingAroundEachOneCurrentWork">
					{allNineLabelsAreVisibleNextILlCheckTheSpacingAroundEachOneCurrentWork}
				</h2>
			</div>
			<div class="ny-latest-note">
				<span class="ny-note-mark">
					<svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true">
						<path d="M7 3.5h10a2 2 0 0 1 2 2v15l-7-4-7 4v-15a2 2 0 0 1 2-2Z" />
						<path d="M9 8h6M9 11.5h6" />
					</svg>
				</span>
				<p data-field="allNineLabelsAreVisibleNextILlCheckTheSpacingAroundEachOneLatestNote">
					{allNineLabelsAreVisibleNextILlCheckTheSpacingAroundEachOneLatestNote}
				</p>
			</div>
			<button
				id="pg-open-chat"
				aria-label="Open chat"
				class="ny-open-chat"
				type="button"
				data-action="openChat"
				onclick={openChat}
			>
				<svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true">
					<path
						d="M5 6.5h14A1.5 1.5 0 0 1 20.5 8v8a1.5 1.5 0 0 1-1.5 1.5H11l-4.5 3v-3H5A1.5 1.5 0 0 1 3.5 16V8A1.5 1.5 0 0 1 5 6.5Z"
					/>
				</svg>Open chat
			</button>
		</article>
	</div>
</main>
