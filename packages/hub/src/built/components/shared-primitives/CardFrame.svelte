<script lang="ts">
  let { heading = "", count = "", rows = [] }: { heading: string; count: string; rows: { title: string; dueLabel: string; sourceLabel: string }[] } = $props();
</script>

<section class="hx-card cf-frame" data-part="CardFrame">
  <header class="cf-head">
    <h2 class="cf-heading">{heading}</h2>
    {#if count !== ""}
      <span class="hx-pill cf-count">{count}</span>
    {/if}
  </header>

  {#if rows.length === 0}
    <p class="cf-empty">No items.</p>
  {:else}
    <ul class="cf-list">
      {#each rows as row}
        <li class="cf-row">
          <span class="cf-title">{row.title}</span>
          <span class="cf-meta">
            {#if row.dueLabel}
              <span class="cf-due">{row.dueLabel}</span>
            {/if}
            {#if row.sourceLabel}
              <span class="cf-source">{row.sourceLabel}</span>
            {/if}
          </span>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .cf-frame {
    width: 100%;
    padding: 18px;
    box-sizing: border-box;
    border-radius: 16px;
    border: 1px solid #dde1e7;
    background: #ffffff;
    color: #0f172a;
  }

  .cf-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 12px;
  }

  .cf-heading {
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
    line-height: 1.3;
    color: #0f172a;
  }

  .cf-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 24px;
    height: 24px;
    padding: 0 8px;
    border-radius: 9999px;
    background: #faecc4;
    border: 1px solid #e2c05b;
    color: #5c4308;
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1;
    box-sizing: border-box;
  }

  .cf-empty {
    margin: 0;
    font-size: 0.875rem;
    color: #64748b;
  }

  .cf-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .cf-row {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding-top: 8px;
    border-top: 1px solid #edf0f4;
  }

  .cf-row:first-child {
    padding-top: 0;
    border-top: none;
  }

  .cf-title {
    font-size: 0.875rem;
    font-weight: 600;
    color: #0f172a;
  }

  .cf-meta {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 0.75rem;
    color: #475569;
  }
</style>
