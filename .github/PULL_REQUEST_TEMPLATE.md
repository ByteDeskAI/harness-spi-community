## Contract Submission Checklist

- **Channel & Version:** `@helms-ai/community-<name>@<epoch>` / `<major.minor.patch>`
- **Use Case:** <!-- Explain what capability boundary this contract models and why it is reusable -->
- **Compatibility:** <!-- Note if this is a new channel or a backwards-compatible addition to an existing channel -->
- **Privacy & Security:** <!-- Confirm all examples and TCK fixtures are synthetic with no credentials, personal data, or private infrastructure -->

### Required Checks
- [ ] Exactly two canonical 2-space JSON files (`contract.json` and `tck.json`, <= 250 KB each, trailing newline) under `contracts/@helms-ai__community-<name>@<epoch>/<semver>/`
- [ ] Every `required` operation is covered by at least one positive check in `tck.json`
- [ ] At least one negative / error-handling check is included (`expectOk: false` or `negative[]`)
- [ ] No maintenance/tooling changes are mixed into this submission PR
- [ ] Validated locally with `node scripts/catalog.mts . ../harness-spi/scripts/harness-spi.mts`
- [ ] Confirmed contribution can be published under the MIT License
