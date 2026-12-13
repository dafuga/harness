<script lang="ts">
	import './HubScheduledPage.css';
	import type { HubScheduledPageProps } from './HubScheduledPage.types';

	let {
		all,
		tracker,
		claude,
		openChat,
		openChat2,
		openChat3,
		openChat4,
		morningSync = 'Morning sync',
		reviewWork = 'Review work',
		afternoonCheck = 'Afternoon check',
		weeklyNotes = 'Weekly notes',
		count4 = 4
	}: HubScheduledPageProps = $props();
</script>

<main class="ny hub-scheduled-page" aria-labelledby="ny-title">
	<div class="ny-wrap">
		<div class="ny-head">
			<div>
				<div class="ny-title-row">
					<h1 class="ny-title" id="ny-title">Scheduled</h1>
					<span class="hx-pill" data-field="count4">{count4}</span>
				</div>
				<p class="ny-summary">Upcoming runs · Lisbon · Fri 11 Dec</p>
			</div>
			<div class="ny-filter" role="group" aria-label="Filter scheduled runs">
				<button
					id="pg-all"
					data-action="all"
					aria-label="All"
					class="ny-filter-btn"
					type="button"
					aria-pressed="true"
					onclick={all}>All</button
				>
				<button
					id="pg-tracker"
					data-action="tracker"
					aria-label="Tracker"
					class="ny-filter-btn"
					type="button"
					aria-pressed="false"
					onclick={tracker}>Tracker</button
				>
				<button
					id="pg-claude"
					data-action="claude"
					aria-label="Claude"
					class="ny-filter-btn"
					type="button"
					aria-pressed="false"
					onclick={claude}>Claude</button
				>
			</div>
		</div>
		<ul class="ny-grid" role="list">
			<li>
				<article class="hx-card ny-tile ny-tile--first" aria-labelledby="ny-q1">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--mark"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><path d="M6 4v3M18 4v3M4 9h16M5 6h14a1 1 0 0 1 1 1v12H4V7a1 1 0 0 1 1-1z" /><path
									d="M8 13h3M8 16h6"
								/></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Tracker</p>
							<p class="ny-kind">09:00 · Lisbon</p>
						</div>
					</div>
					<h2 class="ny-q" id="ny-q1" data-field="morningSync">{morningSync}</h2>
					<p class="ny-recurrence">Repeats · 09:00</p>
					<button
						id="pg-open-chat"
						data-action="openChat"
						aria-label="Open chat"
						class="ny-review"
						type="button"
						onclick={openChat}
						>Open chat <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></button
					>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile ny-tile--calm" aria-labelledby="ny-q2">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--calm"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Claude</p>
							<p class="ny-kind">10:30 · Lisbon</p>
						</div>
					</div>
					<h2 class="ny-q" id="ny-q2" data-field="reviewWork">{reviewWork}</h2>
					<p class="ny-recurrence">Repeats · 10:30</p>
					<button
						id="pg-open-chat-2"
						data-action="openChat2"
						aria-label="Open chat"
						class="ny-review"
						type="button"
						onclick={openChat2}
						>Open chat <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></button
					>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile" aria-labelledby="ny-q3">
					<div class="ny-tile-head">
						<span class="ny-glyph"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><path d="M6 4v3M18 4v3M4 9h16M5 6h14a1 1 0 0 1 1 1v12H4V7a1 1 0 0 1 1-1z" /><path
									d="M8 13h8M8 16h5"
								/></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Tracker</p>
							<p class="ny-kind">13:00 · Lisbon</p>
						</div>
					</div>
					<h2 class="ny-q" id="ny-q3" data-field="afternoonCheck">{afternoonCheck}</h2>
					<p class="ny-recurrence">Repeats · 13:00</p>
					<button
						id="pg-open-chat-3"
						data-action="openChat3"
						aria-label="Open chat"
						class="ny-review"
						type="button"
						onclick={openChat3}
						>Open chat <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></button
					>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile ny-tile--quiet" aria-labelledby="ny-q4">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--quiet"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Claude</p>
							<p class="ny-kind">16:00 · Lisbon</p>
						</div>
					</div>
					<h2 class="ny-q" id="ny-q4" data-field="weeklyNotes">{weeklyNotes}</h2>
					<p class="ny-recurrence">Repeats · 16:00</p>
					<button
						id="pg-open-chat-4"
						data-action="openChat4"
						aria-label="Open chat"
						class="ny-review"
						type="button"
						onclick={openChat4}
						>Open chat <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></button
					>
				</article>
			</li>
		</ul>
	</div>
</main>
