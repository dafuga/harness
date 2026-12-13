<script lang="ts">
	import './HubTasksPage.css';
	import type { HubTasksPageProps } from './HubTasksPage.types';

	let {
		taskId = 'check-tablet-layout',
		taskId2 = 'set-reminder-time',
		taskId3 = 'restore-workspace',
		taskId4 = 'test-new-palette',
		checkTabletLayout = 'Check tablet layout',
		setReminderTime = 'Set reminder time',
		restoreWorkspace = 'Restore workspace',
		testNewPalette = 'Test new palette'
	}: HubTasksPageProps = $props();
</script>

<main class="ny hub-tasks-page" aria-labelledby="ny-title">
	<div class="ny-wrap">
		<div class="ny-head">
			<div class="ny-heading">
				<h1 class="ny-title" id="ny-title">Tasks</h1>
				<p class="ny-summary">Four tasks across your workspaces.</p>
			</div>
		</div>
		<ul class="ny-grid" role="list">
			<li>
				<article class="hx-card ny-tile ny-tile--first">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--mark"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><path d="M4 5h16v14H4zM7 9h10M7 12h6M7 15h8" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Harness</p>
							<p class="ny-kind">Running</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="checkTabletLayout">{checkTabletLayout}</h2>
					<a id="pg-open-task" aria-label="Open task" class="ny-review" href={`/tasks/${taskId}`}
						>Open task <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></a
					>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile ny-tile--calm">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--calm"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><path d="M6 4v3M18 4v3M4 9h16M5 6h14v14H5z" /><path d="M8 13h3M8 16h6" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Nudge</p>
							<p class="ny-kind">Needs you</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="setReminderTime">{setReminderTime}</h2>
					<a id="pg-open-task-2" aria-label="Open task" class="ny-review" href={`/tasks/${taskId2}`}
						>Open task <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></a
					>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile">
					<div class="ny-tile-head">
						<span class="ny-glyph"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><path d="M4 19V9l8-5 8 5v10zM4 9h16M9 19v-6h6v6" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Harbor</p>
							<p class="ny-kind">Blocked</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="restoreWorkspace">{restoreWorkspace}</h2>
					<a id="pg-open-task-3" aria-label="Open task" class="ny-review" href={`/tasks/${taskId3}`}
						>Open task <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></a
					>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile ny-tile--quiet">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--quiet"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" /><circle
									cx="12"
									cy="12"
									r="8"
								/></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Fluora</p>
							<p class="ny-kind">Running</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="testNewPalette">{testNewPalette}</h2>
					<a id="pg-open-task-4" aria-label="Open task" class="ny-review" href={`/tasks/${taskId4}`}
						>Open task <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></a
					>
				</article>
			</li>
		</ul>
	</div>
</main>
