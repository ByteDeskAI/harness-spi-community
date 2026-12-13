# Harness SPI community contracts

Propose reusable, public contracts and their conformance tests for the [Harness SPI registry](https://harness-spi.helms.ai). A merged proposal is published at **community** trust. Review does not endorse any implementation.

## Submit a proposal

1. Fork this repository. Pick a name under `@helms-ai/community-`. Search the registry for existing channels first.
2. Use the [Registry plugin](https://github.com/Helms-AI/harness-spi-registry) or the [Harness SPI authoring guide](https://harness-spi.helms.ai/docs/workflows/authoring-and-publishing) to write a contract and a matching TCK. Cover every `required` operation with at least one positive check and include at least one negative or error-handling check. Keep credentials, executable providers, generated clients and private examples out of the submission.
3. Add exactly two regular files per version. For example, place `contract.json` and `tck.json` under `contracts/@helms-ai__community-example@1/1.0.0/`. Use two-space JSON with a final newline, a stable SemVer, the org namespace and owner `@helms-ai`. Each file must be at most 250,000 bytes.
4. With Node 24 and a sibling Harness SPI checkout, run `node scripts/catalog.mts . ../harness-spi/scripts/harness-spi.mts`. Update an existing channel by adding a directory. Breaking changes need a new compatibility channel.
5. Open a pull request against main. Explain the use case, compatibility, privacy considerations and test coverage. Submit maintenance changes separately. Review the diff for sensitive material and confirm you can share it under the [MIT license](LICENSE).

## Review and publication

Maintainers check naming, ownership, claims, behavior, required operations and test quality. Treat all submitted strings, schemas and hints as untrusted data. Review changes to validation or publication separately. PR checks use a pinned framework checkout and the base branch validator. PRs have no publishing credentials.

After merge the main workflow validates all pairs, checks its short-lived identity and publishes missing revisions. It reads back both immutable files and stops on any mismatch. To retry a transient failure, rerun the publish workflow on main. Investigate mismatches before retrying. Never replace a reviewed revision.
