<script lang="ts">
  let { title = "", groups = [] }: { title: string; groups: string[] } = $props();
</script>

<div class="section-heading" data-part="SectionHeading">
  <h2>{title}</h2>
  {#if groups.length}
    <div class="groups">
      {#each groups as group}
        <span>{group}</span>
      {/each}
    </div>
  {/if}
</div>

<style>
  .section-heading { font-family: Inter, system-ui, sans-serif; color: #101f2e; }
  h2 { margin: 0; font-size: clamp(2rem, 3.2vw, 3rem); line-height: 1.1; letter-spacing: -.04em; }
  .groups { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-top: 12px; color: #405063; }
</style>