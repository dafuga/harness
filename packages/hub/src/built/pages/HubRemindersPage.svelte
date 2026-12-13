<script lang="ts">
	import './HubRemindersPage.css';

	interface Props {
		newReminder?: () => void;
		open?: () => void;
		open2?: () => void;
		open3?: () => void;
		open4?: () => void;
		reviewReleaseNotes?: string;
		setFocusBlock?: string;
		checkSyncStatus?: string;
		sharePaletteDraft?: string;
	}

	let {
		newReminder,
		open,
		open2,
		open3,
		open4,
		reviewReleaseNotes = 'Review release notes',
		setFocusBlock = 'Set focus block',
		checkSyncStatus = 'Check sync status',
		sharePaletteDraft = 'Share palette draft'
	}: Props = $props();
</script>

<main class="ny hub-reminders-page" aria-labelledby="ny-title">
	<div class="ny-wrap">
		<div class="ny-head">
			<div class="ny-heading">
				<h1 class="ny-title" id="ny-title">Reminders</h1>
				<p class="ny-summary">Fri 11 Dec · Lisbon · Today</p>
			</div>
			<div class="ny-head-actions">
				<button
					id="pg-new-reminder"
					data-action="newReminder"
					aria-label="New reminder"
					class="ny-review ny-new"
					type="button"
					onclick={newReminder}
				>
					New reminder <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
						><path d="M12 5v14M5 12h14" /></svg
					>
				</button>
			</div>
		</div>
		<ul class="ny-grid" role="list">
			<li>
				<article class="hx-card ny-tile ny-tile--first">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--mark"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><path d="M6 4v3M18 4v3M4 9h16M5 6h14v14H5z" /><path d="M8 13h3M8 16h6" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">09:00</p>
							<p class="ny-kind">Harness</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="reviewReleaseNotes">{reviewReleaseNotes}</h2>
					<button
						id="pg-open"
						data-action="open"
						aria-label="Open"
						class="ny-review"
						type="button"
						onclick={open}
						>Open <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></button
					>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile ny-tile--calm">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--calm"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">11:30</p>
							<p class="ny-kind">Nudge</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="setFocusBlock">{setFocusBlock}</h2>
					<button
						id="pg-open-2"
						data-action="open2"
						aria-label="Open"
						class="ny-review"
						type="button"
						onclick={open2}
						>Open <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></button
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
							<p class="ny-project">14:00</p>
							<p class="ny-kind">Harbor</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="checkSyncStatus">{checkSyncStatus}</h2>
					<button
						id="pg-open-3"
						data-action="open3"
						aria-label="Open"
						class="ny-review"
						type="button"
						onclick={open3}
						>Open <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></button
					>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile ny-tile--quiet">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--quiet"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><path d="M6 4v3M18 4v3M4 9h16M5 6h14v14H5z" /><path d="m9 14 2 2 4-4" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">16:30</p>
							<p class="ny-kind">Fluora</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="sharePaletteDraft">{sharePaletteDraft}</h2>
					<button
						id="pg-open-4"
						data-action="open4"
						aria-label="Open"
						class="ny-review"
						type="button"
						onclick={open4}
						>Open <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></button
					>
				</article>
			</li>
		</ul>
	</div>
</main>
