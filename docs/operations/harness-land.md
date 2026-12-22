# Harness Land

`harness land` is the only way Harness pull requests land. Every landing runs LandFactory (`designs/factories/LandFactory/factory.json`), so its rules live in the factory's steps. `tracker land <item> <PR>` runs the same command from the Harness checkout you are in.

## Modes

| Command                           | Merges                                        | Checks                                                | Compares with    |
| --------------------------------- | --------------------------------------------- | ----------------------------------------------------- | ---------------- |
| `harness land <PR>`               | One pull request to `main` (squash)           | Every unit the change affects                         | `main`           |
| `harness land <PR> --mode direct` | One pull request to the batch branch (squash) | The changed parts' own captures and tests, plus types | The batch branch |
| `harness land --mode sweep`       | The batch branch to `main` (merge commit)     | Every unit the batch affects                          | `main`           |

The batch branch is `hub-finish-batch` unless `--batch` names another. Before a sweep, merge `main` into it.

## What blocks

- A selected unit without a result, or one that was cancelled.
- A code unit that passed on the base and fails now.
- A part that scores more than 0.5 points lower than on the base, or that no longer reaches its target.
- A part named with `--target` that is below its design target or was not measured. No option lifts this.

A failure that the base already has is reported as known and does not block. When the head or the base moved, the landing is checked again on the new commits, at most four times. In direct mode, a batch that only moved elsewhere does not need a new check.

## Exceptions

- `--skip-tests` works only for a landing on `main`, and needs `--by <who>` and `--reason <text>`.
- `--accept-tolerances` needs `--by <who>`. It accepts lower design scores of parts not named with `--target`, never a failing code unit.

Both are kept in the receipt and in the note on `--item`.

## Build Integration

`harness build` calls `harness land` when every built part meets its design target and its unit tests pass. Otherwise the pull request stays open for review.
