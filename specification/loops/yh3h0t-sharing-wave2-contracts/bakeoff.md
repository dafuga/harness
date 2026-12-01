# Contract writer bake-off: Hydrogen vs Sonnet (Opus judged), 30 Nov 2026

**Recommendation: Sonnet 5.5 writes all contracts.** It won 10 of 10, passed first try 9 of 10, and
cost less per accepted contract ($1.20 vs $3.91), even though Hydrogen is about 25% cheaper per token.

## What was tested

- The 10 next unwritten contracts: E2E sharing (yh3h0t) modules #13-#22. They cover test fixtures,
  a mock hub, an HTTP helper, an HTTP transport, peer trust, membership flows, the client facade, a
  browser keystore, a Mac Keychain adapter, and a D1 database migration. That is a mix of easy and hard.
- Each writer ran alone in its own read-only copy of the repo at the Wave 1 commit, with the same brief
  and the same format as the Lists contracts that Haiku built 7 of 7 first try. Hydrogen ran on
  `gemini-4-hydrogen-high` (agy) and Sonnet on `claude-sonnet-5-5` with high effort. Neither saw
  the other.
- Opus 5.5 (high) reviewed both versions of each contract side by side without knowing which model
  wrote which (21 review runs). It scored each contract 1-5 on correctness, completeness,
  testability and size/clarity, and marked fatal errors. Any contract that was not accepted got one
  repair round by its own writer, then a fresh Opus re-review.

## Results

| #   | Module                 | Hydrogen scores (1st) | Hydrogen verdict -> after 1 repair | Sonnet scores (1st) | Sonnet verdict -> after repair | Opus prefers |
| --- | ---------------------- | --------------------- | ---------------------------------- | ------------------- | ------------------------------ | ------------ |
| 13  | test fixtures          | 3/3/2/3, 2 fatal      | reject -> still needs repair       | 5/4/5/4             | accept                         | Sonnet       |
| 14  | mock hub               | 2/4/2/2, 2 fatal      | repair -> still needs repair       | 4/5/5/4             | accept                         | Sonnet       |
| 15  | HTTP request helper    | 3/2/3/3               | repair -> accept                   | 5/5/5/4             | accept                         | Sonnet       |
| 16  | HTTP transport         | 3/2/2/3, 1 fatal      | reject -> still needs repair       | 5/5/4/4             | accept                         | Sonnet       |
| 17  | peer trust (TOFU pins) | 3/4/3/3, 1 fatal      | repair -> accept                   | 5/5/5/4             | accept                         | Sonnet       |
| 18  | membership flows       | 3/2/2/3, 1 fatal      | reject -> still needs repair       | 5/5/5/4             | accept                         | Sonnet       |
| 19  | client facade          | 3/3/2/2, 1 fatal      | reject -> still needs repair       | 4/3/5/4, 1 fatal    | repair -> accept               | Sonnet       |
| 20  | browser keystore       | 3/3/2/4               | repair -> still needs repair       | 5/5/5/4             | accept                         | Sonnet       |
| 21  | Mac Keychain adapter   | 3/3/3/4               | repair -> accept                   | 5/5/5/4             | accept                         | Sonnet       |
| 22  | D1 migration           | 4/3/3/4               | repair -> accept                   | 5/5/5/4             | accept                         | Sonnet       |

Scores are correctness / completeness / testability / size-clarity.

| Writer   | Accepted first try | Accepted after 1 repair | Contracts with a fatal error | Mean score /20 | Avg time per draft | Avg tokens per draft (in incl. cache / out) | List cost, drafts + repairs | Cost per accepted                |
| -------- | ------------------ | ----------------------- | ---------------------------- | -------------- | ------------------ | ------------------------------------------- | --------------------------- | -------------------------------- |
| Hydrogen | 0/10               | 4/10                    | 6                            | 11.4           | 4m06s              | 2.56M / 39k                                 | $9.36 + $6.28 = $15.64      | **$3.91** (6 still not accepted) |
| Sonnet   | 9/10               | 10/10                   | 1                            | 18.4           | 4m08s              | 1.04M / 35k                                 | $11.00 + $0.95 = $11.95     | **$1.20**                        |

- List prices: Sonnet $2/$10 per M in/out, Hydrogen $1.50/$7.50, Opus $4/$20. Cache reads are
  priced at 0.1x input and Claude 1h cache writes at 2x. The Claude CLI's own figure for Sonnet was
  $10.96.
- Hydrogen read about 2.5 times as many input tokens per contract and wrote slightly more, so its
  25% lower per-token price did not make it cheaper. On top of that, it needed a repair on every
  contract.
- Opus review cost: $31.72 list for 21 reviews, about $1.50 per review ($26.93 by the CLI's own figure).
- Quota pools (other sessions share these, so the readings are approximate):
  - Claude weekly went from 29% to 30% used, and the Claude 5-hour window from 9% to 19% used. This covers Sonnet plus all the Opus reviews.
  - Gemini weekly remaining went from 70% to 63%, and the Gemini 5-hour remaining from 79% to 54%. These readings were taken after Hydrogen's first draft.

## Typical Hydrogen failures (Opus findings)

- #13 fixtures: no fail-closed mock guard, and most fixtures had no construction recipe, so the builder would have to invent the keys and chain entries.
- #14 mock hub: re-implemented the Wave 1 chain-entry hash instead of calling it, and the class could not fit the 120-line limit.
- #16 transport: depended on module #15 without stating its signature, plus an ambiguous fallback path.
- #19 facade: a class of about 25 public methods that cannot fit the limits.
- After repair, it still missed security rules, for example #14 did not check that the person accepting an invite is the invitee.

Sonnet's one fatal (#19): no operation created a shared resource, meaning the genesis chain entry and the owner grants. One repair fixed it.

## Things that need attention (flagged)

1. Each contract was written alone, so the interfaces between modules (#15 helper <-> #16 transport <-> #19 facade, #13 fixtures <-> #14 mock hub) are not yet cross-checked. Before Haiku builds, run one alignment pass over the whole wave. This session does that next on the 10 Sonnet contracts.
2. Some contracts call Wave 1 functions that are still stubs ("Not implemented") at this commit. Build them only after Wave 1B/1C lands.

## Steady state proposed

Sonnet writes every contract. A separate Sonnet session does the review pass, followed by one alignment pass per wave. Opus spot-checks about 1 in 10 and flags anything odd to the project owner. Hydrogen is not used for contracts. Modules stay on Haiku.
