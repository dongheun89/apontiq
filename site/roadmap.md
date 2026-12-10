# Roadmap

## Where we are

The six commands (`scan`, `init`, `preflight`, `status`, `resolve`, `reply`) and the [GitHub Action](/github-action) are shipped and tested. The Action was tested end to end, with classification through the subscription, in a sandbox repository ([#37](https://github.com/douglaskurotaki/apontiq/issues/37)). The package has been on npm since 0.1.0; from 0.1.1 on, each version is released from its tag with a provenance attestation ([#35](https://github.com/douglaskurotaki/apontiq/issues/35)).

There is still little real review history in the pilot repositories: the per-path priors, the effect of the team rules and the preflight measurement were tested with fixtures, not at scale.

## Next steps

Each item is an open issue. Comment on it if it matches your case.

| Item | Issue |
|---|---|
| Validate at scale: run on a second repository and measure the done criteria | [#85](https://github.com/douglaskurotaki/apontiq/issues/85) |
| Semantic duplicates: confirm with the model that two threads point to the same problem | [#86](https://github.com/douglaskurotaki/apontiq/issues/86) |
| Production data on demand to decide findings | [#87](https://github.com/douglaskurotaki/apontiq/issues/87) |
| Web dashboard with the diagnosis and the closure | [#88](https://github.com/douglaskurotaki/apontiq/issues/88) |
| GitHub App with a server: one-click install and PRs from forks | [#10](https://github.com/douglaskurotaki/apontiq/issues/10), postponed by [ADR-0009](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0009-sem-servidor-por-enquanto.md) |

The full list is in the [repository's issues](https://github.com/douglaskurotaki/apontiq/issues). What changes in each version is in the [CHANGELOG](https://github.com/douglaskurotaki/apontiq/blob/main/CHANGELOG.md).
