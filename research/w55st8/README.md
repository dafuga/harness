# Merge inventory for dafuga/harness (5 Dec 2026, ~12:00Z)

Throwaway research branch for tracker item w55st8 (Wayfinder: merge everything). Never merged.

Source: `gh pr list --state open` plus `git merge-tree` and `git merge-base --is-ancestor` against
`origin/main` 12152582cb, `build/integration-4dec` and the ewbxdf landing batch head (PR #807, 563c49c2e0).

## Files

- `open-prs.tsv`: all 247 open PRs. `vs_base` is a merge-tree result against the PR's base,
  `net_files_if_merged` the files main would change, `in_ewbxdf_807` / `in_integration` whether the
  PR head is already an ancestor of that branch.
- `branches-without-pr.tsv`: 695 remote branches with no open PR whose head is on neither main nor
  integration. `net_files_vs_integration` is the file count a merge into integration would change
  (`C` = conflict); `closed_pr_state` is MERGED/CLOSED/never-PR.

## Headline numbers

- Open PRs: 203 into main, 16 into `build/integration-4dec`, 28 stacked (23 on deleted bases).
- 194 of 203 main PRs show a red check; yv1fy5 found the integration ones are mostly
  `unclassified-change` blocks that need a release check.
- `build/integration-4dec` is 1,969 commits ahead of main and contains 122 main PRs.
- The ewbxdf batch (#807) contains about 125; 119 are in both. The two branches conflict.
- 80 main PRs sit in neither branch.
- Branches without PR: 168 from merged PRs, 54 from closed PRs, 411 never had a PR
  (backup/ 142, feat/ 111, fix/ 106, build/ 64, share/ 39, nuc/ 31, design/ 31, cloud/ 27).
- The dcnuc3 GitHub app sees only dafuga/harness and old dafuga repos (resource-provider 9 open,
  harbor-cli 7, eos_rng_contract 4, trustline 1). Other product repos need listing from the Mac.
