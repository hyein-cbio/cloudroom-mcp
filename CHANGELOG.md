# Changelog

## 0.1.2 — 2026-11-30

### Changed

- Default Cloud execution to the Pi harness (`pi`) with `openai/gpt-6.2-sol` at `high` reasoning for both `thread_spawn` and `thread_tell`.
- Normalize loopback host aliases (`127.0.0.1`, `localhost`, `[::1]`) on the same port to a shared cross-process lock scope.
- Treat blank/whitespace-only optional `CLOUDROOM_*` environment variables consistently as unset defaults, and reject NUL bytes in `CLOUDROOM_CLI_PATH` and `CLOUDROOM_LOCK_DIR`.
- Scale per-event `thread_get` data budgets by actual returned event count instead of requested `event_limit`, and bound/validate `event.data.requestId`.
- Expand `thread_get` `snapshot_changed` detection to cover queue count, provider/model/reasoning, and `lastError` changes.

### Fixed

- Settle failed `room-cli` spawns immediately on `error` when no process launched, classify pre-aborted `TimeoutError` signals as `timeout`, and avoid splitting UTF-16 surrogate pairs when truncating output/errors.
- Recognize `ssh://git@github.com[:22]/owner/repo[.git]` and trailing-slash SSH remotes in `repositoryFromRemote`, and classify pre-aborted registration failures with `phase` and `github_repo` before allocating a deadline timer.
- Report `settings_updated: "unknown"` and `native_session_may_have_changed` accurately when `thread update` fails with `outcome_unknown: true`, allow `execution.reasoningLevel === null` to update cleanly, re-check `writable()` after settings updates, validate spawned `thread.id` against `threadId` max length, reject unallowlisted repositories before taking spawn locks, and return structured `GatewayError` on pre-aborted tool calls.
- Guard non-`Error` message extraction and duplicate `SIGINT`/`SIGTERM` shutdown calls in `server.mjs`, and avoid masking primary errors in CI `handshake()` cleanup.

### Documentation & Testing

- Reorganize English and Korean READMEs around a 4-step onboarding flow covering `room-cli` installation (bundled inside the Cloudroom desktop app), Cloud/provider/GitHub authentication, MCP client activation, environment variable reference, and troubleshooting.
- Expand the automated test suite to 91 tests covering CLI process lifecycle, config/schema boundaries, lock scoping, GitHub remote normalization, service edge cases, and stdio MCP annotations/startup failures.

## 0.1.1 — 2026-11-06

### Added

- Public npm distribution with the `cloudroom-mcp` executable and version-pinned `npx` setup for MCP clients.
- Repository metadata, English/Korean onboarding, explicit Cloudroom prerequisites and tested-version guidance.
- Packaging regression tests that exclude local indexes, credentials, tests, and CI files from the tarball.
- Parallel Node.js 22 checks and tests in one shared Modal CI app, plus offline dispatcher regression tests.

### Fixed

- Bind spawn titles as `--title=value` so leading dashes cannot become CLI options.
- Read the MCP server version from `package.json` to prevent release-version drift.
- Limit npm package contents to runtime modules and public documents/examples with a `files` allowlist.
- Report Cloudroom's `caller_proof_required` rejection as `github_registration_requires_approval` with manual recovery guidance, without bypassing host access controls or retrying.

### Compatibility

- Requires Node.js 22+ and a separately configured Cloudroom installation.
- Release validation targets Cloudroom 142.0.0 / room-cli v142. The GitHub registration API is internal and may change.
- Existing provider/model/reasoning defaults are unchanged; configure a compatible preset for your own account.
- Live Personal spawn/tell/get/stop succeeded with Codex (`gpt-6.1-sol`, `low`). Automatic GitHub registration was refused by v142's caller-proof gate; users must register missing repositories in the trusted Cloudroom app. Successful live GitHub registration/clone is not verified.

## 0.1.0 — 2026-10-27

- Initial GitHub-only release under the MIT license.
- Four Cloud-only stdio MCP tools: spawn, tell, get, and stop.
- Personal and allowlisted GitHub projects, guarded execution settings, explicit uncertain outcomes, and cross-process mutation locks.
