<script lang="ts">
	import './HubVaultPage.css';
	import type { HubVaultPageProps } from './HubVaultPage.types';

	let {
		pending,
		history,
		review,
		review2,
		review3,
		review4,
		signInToMail = 'Sign in to Mail',
		linkCalendar = 'Link calendar',
		readTaskBoard = 'Read task board',
		exportServiceLog = 'Export service log'
	}: HubVaultPageProps = $props();
</script>

<main class="ny hub-vault-page" aria-labelledby="ny-title">
	<div class="ny-wrap">
		<div class="ny-head">
			<div class="ny-heading">
				<h1 class="ny-title" id="ny-title">Vault</h1>
				<p class="ny-summary">Pending requests · Approval happens on your phone</p>
			</div>
			<div class="ny-head-actions">
				<a id="pg-back-to-home" aria-label="Back to Home" class="ny-home-link" href="/home"
					><svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
						><path d="M19 12H5m7 7-7-7 7-7" /></svg
					>Back to Home</a
				>
				<div class="ny-filter" role="group" aria-label="Requests">
					<button
						id="pg-pending"
						aria-label="Pending"
						class="ny-filter-btn"
						type="button"
						aria-pressed="true"
						data-action="pending"
						onclick={pending}>Pending</button
					>
					<button
						id="pg-history"
						aria-label="History"
						class="ny-filter-btn"
						type="button"
						aria-pressed="false"
						data-action="history"
						onclick={history}>History</button
					>
				</div>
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
							<p class="ny-project">Astra</p>
							<p class="ny-kind">Pending</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="signInToMail">{signInToMail}</h2>
					<button
						id="pg-review"
						aria-label="Review"
						class="ny-review"
						type="button"
						data-action="review"
						onclick={review}
						>Review <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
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
								><path d="M6 4v3M18 4v3M4 9h16M5 6h14v14H5z" /><path d="M8 13h3M8 16h6" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Ember</p>
							<p class="ny-kind">Pending</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="linkCalendar">{linkCalendar}</h2>
					<button
						id="pg-review-2"
						aria-label="Review"
						class="ny-review"
						type="button"
						data-action="review2"
						onclick={review2}
						>Review <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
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
							<p class="ny-project">Terra</p>
							<p class="ny-kind">Pending</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="readTaskBoard">{readTaskBoard}</h2>
					<button
						id="pg-review-3"
						aria-label="Review"
						class="ny-review"
						type="button"
						data-action="review3"
						onclick={review3}
						>Review <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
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
								><path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Nova</p>
							<p class="ny-kind">Pending</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="exportServiceLog">{exportServiceLog}</h2>
					<button
						id="pg-review-4"
						aria-label="Review"
						class="ny-review"
						type="button"
						data-action="review4"
						onclick={review4}
						>Review <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></button
					>
				</article>
			</li>
		</ul>
	</div>
</main>
