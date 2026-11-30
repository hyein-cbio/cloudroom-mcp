# cloudroom-mcp

[English](README.md) | [한국어](README.ko.md)

**Version 0.1.1.** Available on [npm](https://www.npmjs.com/package/cloudroom-mcp) and [GitHub Releases](https://github.com/hyein-cbio/cloudroom-mcp/releases). See [CHANGELOG.md](CHANGELOG.md).

Licensed under the [MIT License](LICENSE).

A **Cloud-only stdio MCP server** wrapping `room-cli`. Local Pi/Devin and other MCP clients submit instructions and inspect results; agents and workspaces run on Cloudroom Cloud VMs.

- Exactly four tools: `thread_spawn`, `thread_tell`, `thread_get`, and `thread_stop`.
- Node.js 22+, no build step. Uses MCP SDK v2; legacy `2025-11-25` stdio connections are also tested.
- The Cloudroom control server must be running locally. **A local control server does not mean local agent execution.**
- Configure Cloud authentication and the chosen provider's authentication/runtime in Cloudroom beforehand. GitHub access is needed for repository-backed projects, not Personal.
- This repository provides the MCP server only. It does not create a SKILL or modify global MCP configuration.

## Contents

- [Upstream project](#upstream-project)
- [Quick start: install `room-cli`, authenticate, and enable MCP](#quick-start-install-room-cli-authenticate-and-enable-mcp)
  - [Step 1: Install Node.js, Cloudroom, and `room-cli`](#step-1-install-nodejs-cloudroom-and-room-cli)
  - [Step 2: Authenticate Cloudroom, your Cloud provider, and GitHub](#step-2-authenticate-cloudroom-your-cloud-provider-and-github)
  - [Step 3: Enable the MCP server in your client](#step-3-enable-the-mcp-server-in-your-client)
  - [Step 4: Verify the MCP server is active](#step-4-verify-the-mcp-server-is-active)
- [Compatibility and prerequisites](#compatibility-and-prerequisites)
- [Defaults and options](#defaults-and-options)
- [Tools](#tools)
- [Safeguards](#safeguards)
- [Troubleshooting](#troubleshooting)
- [GitHub sources and non-goals](#github-sources-and-non-goals)
- [Verification](#verification)

## Upstream project

Cloudroom and `room-cli`: [cloudroom.dev](https://cloudroom.dev) / [davidondrej/cloudroom](https://github.com/davidondrej/cloudroom) (formerly [davidondrej/cloudroom-core](https://github.com/davidondrej/cloudroom-core)).
This repository is an unofficial, independent MCP adapter that invokes `room-cli`; it is not maintained or endorsed by the Cloudroom project. GitHub-only project registration uses one internal Cloudroom HTTP endpoint because the CLI does not expose that operation.

## Quick start: install `room-cli`, authenticate, and enable MCP

**`npm` installs this MCP adapter only**—it does not install Cloudroom, `room-cli`, provider CLIs, or credentials. Follow the four steps below in order.

### Step 1: Install Node.js, Cloudroom, and `room-cli`

1. **Install Node.js 22+** and confirm:

   ```bash
   node --version
   ```

2. **Install and launch Cloudroom (which provides `room-cli`).**
   - **`room-cli` is not distributed as a standalone CLI package** (there is no separate `npm` or Homebrew formula for it). It is bundled inside the Cloudroom desktop app and acts as a thin client against Cloudroom's local control server (`http://127.0.0.1:39886`), so installing and running Cloudroom is required on desktop systems.
   - Download Cloudroom from [cloudroom.dev](https://cloudroom.dev) or [GitHub Releases](https://github.com/davidondrej/cloudroom/releases), install it, and launch the app.
   - Launching Cloudroom automatically:
     - starts the local control server at `http://127.0.0.1:39886` (keep the app/control server running whenever you use `cloudroom-mcp`), and
     - installs the `~/.local/bin/room-cli` symlink pointing into the installed Cloudroom app bundle (for example, inside `/Applications/Cloudroom.app` on macOS).
   - *(Headless Linux servers without the desktop app must install Cloudroom Core from [davidondrej/cloudroom](https://github.com/davidondrej/cloudroom) instead.)*

3. **Verify `room-cli` and the local control server:**

   ```bash
   ~/.local/bin/room-cli --version
   ~/.local/bin/room-cli status --json
   ```

   If `room-cli` is not found on your shell `PATH`, add `~/.local/bin` to your shell profile (for example `~/.zprofile` or `~/.zshrc`):

   ```bash
   export PATH="$HOME/.local/bin:$PATH"
   ```

   `cloudroom-mcp` looks for `~/.local/bin/room-cli` by default. If your `room-cli` executable is at a different path, set `CLOUDROOM_CLI_PATH` to its absolute path in Step 3.

### Step 2: Authenticate Cloudroom, your Cloud provider, and GitHub

Cloud execution has two required authentication steps (Cloudroom Cloud account + Cloud agent provider) and one optional step (GitHub, for repository-backed projects only).

#### 2a. Sign in to Cloudroom Cloud (required)

Connect your local Cloudroom app to your Cloudroom account and Cloud VM either in the app (**Settings → Machines → Cloudroom account**) or from the terminal:

```bash
room-cli cloud sign-in
```

Open and confirm the browser link printed by the command, then check Cloud readiness:

```bash
room-cli cloud status --json
```

Verify that your account is signed in and Cloud is ready before continuing.

#### 2b. Authenticate your Cloud agent provider (required)

Agents run inside your Cloudroom Cloud VM, so the provider you choose must be authenticated for Cloud (separate from any local CLI login).

- **Pi** *(current source default: provider `pi`, model `openai/gpt-6.2-sol`, reasoning `high`)* — send a provider API key via stdin (never pass secrets as command arguments), or configure it in the Cloudroom app:

  ```bash
  room-cli cloud pi key openai
  ```

  Replace `openai` with the Pi provider you want to configure.

- **Codex on Cloud:**

  ```bash
  room-cli cloud codex login
  room-cli cloud codex status --json
  ```

- **Cursor on Cloud:**

  ```bash
  room-cli cloud cursor login
  room-cli cloud cursor status
  ```

  *(Or pipe an API key via stdin with `room-cli cloud cursor key`.)*

- **Other providers (e.g. `acp-devin`, Claude Code):** configure their Cloud authentication in the Cloudroom app.

Inspect which providers and models are available on your Cloud VM:

```bash
room-cli provider list --machine cloud --json
room-cli provider models pi --machine cloud --json
```

> **Note on default model availability:** The current source defaults to `pi` / `openai/gpt-6.2-sol` / `high`, which is **not available on every account**. Also, the pinned npm release (`0.1.1`) predates the switch to the Pi default. Set `CLOUDROOM_DEFAULT_PROVIDER`, `CLOUDROOM_DEFAULT_MODEL`, and `CLOUDROOM_DEFAULT_REASONING_LEVEL` together in Step 3 to match a provider and model available on your account.

#### 2c. Connect GitHub (optional — repository projects only)

Skip this step if you only use Personal (`proj_personal`), which requires no repository or GitHub access.

To run Cloud threads against GitHub repositories, connect GitHub in the Cloudroom app or via CLI:

```bash
room-cli cloud github login
room-cli cloud github status
```

Only pushed remote commits are available to Cloud workspaces; uncommitted local files are never uploaded. On Cloudroom v142, unregistered repositories may need to be registered in the Cloudroom app first (see [Compatibility and prerequisites](#compatibility-and-prerequisites)).

### Step 3: Enable the MCP server in your client

You do **not** run `cloudroom-mcp` as a background daemon—your MCP client launches it automatically over **stdio**. Choose the setup method for your client:

#### Option A: Pi (built-in MCP)

This is an external MCP server, not a Pi extension/package—`pi install` is not needed.

For Personal-only use:

```bash
pi mcp add room --exposure direct -- npx --yes cloudroom-mcp@0.1.1
pi mcp list
```

To allow specific GitHub repositories while keeping Personal as the default, pass `--env` **instead**:

```bash
pi mcp add room --exposure direct \
  --env CLOUDROOM_ALLOWED_GITHUB_REPOS=owner/repository \
  -- npx --yes cloudroom-mcp@0.1.1
pi mcp list
```

Useful variations:
- Make a repository the default (and automatically allowlisted): `--env CLOUDROOM_GITHUB_REPO=owner/repository`.
- Set default provider/model/reasoning or custom `room-cli` path: repeat `--env KEY=VALUE` (see [Environment variables](#environment-variables)).
- Project-local registration: run `pi mcp add room --local ...` from the **coding project's directory** to write `.pi/mcp.json` there (Pi loads project-local MCP configs only after you trust the project).
- Manual configuration: merge [mcp.example.json](mcp.example.json) into `~/.pi/agent/mcp.json` (it includes Pi's `"exposure": "direct"` and `"timeout": 60`).

Notes for Pi:
- `--exposure direct` exposes all four tools directly to the model.
- `pi mcp add room` writes to `~/.pi/agent/mcp.json` and replaces any existing `room` entry (without touching other named servers), so inspect existing settings before re-registering.
- In an already running Pi session, apply changes with:

  ```text
  /reload
  /mcp
  ```

#### Option B: General MCP clients (`mcpServers` JSON)

For clients using the `mcpServers` JSON format (for example Claude Desktop, Cursor, Windsurf, or Antigravity), merge this version-pinned entry into your client's MCP settings without overwriting other servers:

```json
{
  "mcpServers": {
    "room": {
      "command": "npx",
      "args": ["--yes", "cloudroom-mcp@0.1.1"]
    }
  }
}
```

To allow GitHub repositories or customize defaults, add an `env` object to the `room` entry:

```json
{
  "mcpServers": {
    "room": {
      "command": "npx",
      "args": ["--yes", "cloudroom-mcp@0.1.1"],
      "env": {
        "CLOUDROOM_ALLOWED_GITHUB_REPOS": "owner/repository",
        "CLOUDROOM_DEFAULT_PROVIDER": "pi",
        "CLOUDROOM_DEFAULT_MODEL": "openai/gpt-6.2-sol",
        "CLOUDROOM_DEFAULT_REASONING_LEVEL": "high"
      }
    }
  }
}
```

Important client configuration notes:
- **No clone or global install required.** `npx` needs npm registry access on first use. Upgrade later by explicitly changing the pinned version.
- **Register `cloudroom-mcp` (or `server.mjs`), never `room-cli` directly:** `room-cli` does not speak MCP.
- **Transport is stdio only:** do not configure it as an HTTP/SSE MCP server or point an MCP URL at `http://127.0.0.1:39886`.
- **`command` and `args`:** `command` is a single executable and `args` is an array, not a shell command string. If a GUI client cannot find `npx` on `PATH`, set `command` to the absolute path of `npx` (find it with `which npx`).
- **Timeout:** if your client supports per-server MCP timeouts, set it higher than the server's 45-second default deadline—for example **60 seconds** (check your client's timeout unit).
- **Other config formats:** some clients use `servers` or TOML instead of `mcpServers`; use the same executable, arguments, and `env` values in that client's format.
- **Reload/restart** your client's MCP connections after editing the configuration.

#### Option C: Run from source (development or offline use)

Clone the repository to a stable local path and install dependencies once:

```bash
git clone https://github.com/hyein-cbio/cloudroom-mcp.git
cd cloudroom-mcp
npm ci
```

No build step, global npm install, or background service is required. Register `server.mjs` with `node`:

```json
{
  "mcpServers": {
    "room": {
      "command": "node",
      "args": ["/absolute/path/to/cloudroom-mcp/server.mjs"]
    }
  }
}
```

To use a `.env` file instead of an inline `env` object, copy `.env.example` to `.env`, edit it, and pass `--env-file`:

```json
{
  "mcpServers": {
    "room": {
      "command": "node",
      "args": [
        "--env-file=/absolute/path/to/cloudroom-mcp/.env",
        "/absolute/path/to/cloudroom-mcp/server.mjs"
      ]
    }
  }
}
```

- In Pi, replace `npx --yes cloudroom-mcp@0.1.1` with `node /absolute/path/to/cloudroom-mcp/server.mjs` (optionally placing `--env-file=/absolute/path/to/cloudroom-mcp/.env` between `node` and `server.mjs`).
- `.env` is **not** loaded automatically by `node server.mjs` or `npm start`—you must pass `--env-file` or supply variables through the process environment.
- If a GUI client cannot find `node` on `PATH`, use the absolute path to `node`.

### Step 4: Verify the MCP server is active

1. **Check tool discovery in your client:**
   Confirm `room` is connected and exposes all four tools:
   - `thread_spawn`
   - `thread_tell`
   - `thread_get`
   - `thread_stop`

   In Pi, they appear with the server prefix: `mcp__room__thread_spawn`, `mcp__room__thread_tell`, `mcp__room__thread_get`, and `mcp__room__thread_stop`. Run `pi mcp list` (or `/mcp` inside Pi) to verify connection status and surface any startup errors.
   Discovering tools does **not** create a Cloud thread or incur usage.

2. **Optional manual startup check:**
   If your client fails to connect, run the server directly in a terminal to see startup diagnostics:

   ```bash
   npx --yes cloudroom-mcp@0.1.1
   ```

   *(Or `node --env-file=.env server.mjs` when running from source.)*
   - **Healthy startup:** the process stays open and waits silently for MCP JSON-RPC input on stdin (press `Ctrl+C` to exit). Only MCP JSON-RPC is written to stdout; logs and startup errors go to stderr.
   - **Misconfiguration:** invalid environment variables or a missing/non-executable `room-cli` prints `[cloudroom-mcp] Startup failed: ...` to stderr and exits immediately.

## Compatibility and prerequisites

- Node.js **22+**; CI tests Node.js 22, 24, and 26 across Linux and macOS. Live Cloudroom validation is separate.
- Release validation uses **Cloudroom 142.0.0 / room-cli v142**. This is a tested version, not a promise that all earlier or later versions work.
- The local control server must be running, Cloud must be ready, and the selected provider must be authenticated. Use `room-cli --version`, `room-cli status --json`, and `room-cli cloud status --json` to inspect your setup.
- GitHub-backed tasks additionally need Cloudroom GitHub access. Only pushed remote content is available, not uncommitted local files.
- **Known v142 limitation:** automatic registration of a missing GitHub project may be refused with `caller_proof_required`. This adapter does not forge caller proof. Register the repository yourself in the trusted Cloudroom app first, then retry with the same spawn UUID and inputs after inspecting projects. Existing matching projects avoid the registration endpoint; Personal does not need it.
- The GitHub registration endpoint is internal and may change; recheck compatibility when updating Cloudroom. Do not use this adapter with an untrusted local control server.
- The current source defaults to Pi / OpenAI GPT-6.2 Sol / `high`. This model is **not available on every account**. Set `CLOUDROOM_DEFAULT_PROVIDER`, `CLOUDROOM_DEFAULT_MODEL`, and `CLOUDROOM_DEFAULT_REASONING_LEVEL` together for your account. The pinned npm release (`0.1.1`) predates this change; set those variables explicitly to use the Pi preset with that release.

## Defaults and options

### Execution defaults

| Setting | Default | How to override |
|---|---|---|
| `machine` | `cloud` | Cloud only; Local/native execution is intentionally excluded |
| `base_branch` | Omitted | Repository projects only: spawn input or `CLOUDROOM_DEFAULT_BASE_BRANCH`; never sent for Personal |
| `provider` (agent harness) | `pi` | Spawn/tell input or `CLOUDROOM_DEFAULT_PROVIDER` |
| `model` | `openai/gpt-6.2-sol` | Spawn/tell input or `CLOUDROOM_DEFAULT_MODEL` |
| `reasoning_level` | `high` | Spawn/tell input or `CLOUDROOM_DEFAULT_REASONING_LEVEL` |
| `github_repo` | Omitted → Personal (`proj_personal` internally) | Optional `CLOUDROOM_GITHUB_REPO`; tool overrides must be allowlisted GitHub `owner/repository` identifiers |

### Environment variables

All environment variables are optional. Pass them via your MCP client's `env` block, `pi mcp add --env`, or `--env-file=.env` (see [.env.example](.env.example)).

| Variable | Default | Purpose |
|---|---|---|
| `CLOUDROOM_GITHUB_REPO` | Unset (Personal) | Default GitHub repository (`owner/repository`); automatically allowlisted |
| `CLOUDROOM_ALLOWED_GITHUB_REPOS` | Unset | Comma-separated additional allowed GitHub `owner/repository` values (Personal is always allowed) |
| `CLOUDROOM_CLI_PATH` | `~/.local/bin/room-cli` | Absolute path to the `room-cli` executable |
| `CLOUDROOM_SERVER_URL` | `http://127.0.0.1:39886` | Loopback HTTP origin of the local Cloudroom control server (no credentials, path, query, or hash) |
| `CLOUDROOM_DEFAULT_BASE_BRANCH` | Unset | Default remote branch for repository projects (ignored for Personal) |
| `CLOUDROOM_DEFAULT_PROVIDER` | `pi` | Default Cloudroom provider/agent harness |
| `CLOUDROOM_DEFAULT_MODEL` | `openai/gpt-6.2-sol` | Default model ID |
| `CLOUDROOM_DEFAULT_REASONING_LEVEL` | `high` | Default reasoning level |
| `CLOUDROOM_TIMEOUT_MS` | `45000` | Total operation deadline in ms (`100`–`120000`) |
| `CLOUDROOM_LOCK_DIR` | `~/.local/state/cloudroom-mcp/locks` | Absolute path to the cross-process lock directory |

### Repository and execution rules

An unset or blank `CLOUDROOM_GITHUB_REPO` selects Personal. The default repository is automatically allowlisted; additional repositories use the comma-separated `CLOUDROOM_ALLOWED_GITHUB_REPOS` setting. With neither setting, only Personal is allowed.
The get/tell/stop tools verify the Cloud target and the project's current GitHub remote, not its display name or a remembered project ID.

Only `owner/repository` is accepted as repository input. URLs, SSH clone strings, `.git` suffixes, project IDs, project names, and local paths are rejected.
Identifiers are compared case-insensitively. Invalid or inaccessible repository selections never fall back to Personal or local execution.
The old `project` tool argument and nonblank `CLOUDROOM_PROJECT_ID` / `CLOUDROOM_ALLOWED_PROJECT_IDS` settings are rejected; migrate to GitHub identifiers.

Personal has no repository: server-level branch defaults are ignored, and explicitly supplying `base_branch` for Personal is rejected before any CLI call.
For repository projects, an omitted branch uses Cloudroom's own default unless `CLOUDROOM_DEFAULT_BASE_BRANCH` is configured.

**The controlling LLM can specify options according to the user's instructions.**
Defaults are also provided in tool descriptions and server instructions.
Omitted execution options use **server defaults**, not the thread's existing settings.
When choosing another provider, also supply a compatible `model` and `reasoning_level`.
Cloudroom and the provider perform final model validation; this adapter does not guess or rewrite model IDs.

Cloudroom's `--provider pi` selects the Pi agent harness; the `openai/` prefix in `--model openai/gpt-6.2-sol` selects Pi's OpenAI provider.
Thinking is passed explicitly as `--reasoning-level high` by default. Devin is still selectable as `acp-devin` with a compatible model.

Cloud execution uses full permissions. Input validation in this server does not give the remote agent a restricted permission mode.
Executing requests may consume your account's model and Cloud usage.

## Tools

### thread_spawn

```json
{
  "request_id": "b8f7774e-6e7c-42d8-bd16-35b2a3adc22e",
  "prompt": "Inspect the repository and summarize its tests.",
  "title": "GitHub repository check",
  "github_repo": "owner/repository",
  "machine": "cloud",
  "provider": "pi",
  "model": "openai/gpt-6.2-sol",
  "reasoning_level": "high"
}
```

Required: `request_id` (UUID), `prompt`. Optional: `title`, `github_repo`, and the execution options above.
Omit `github_repo` with no server default repository to work in Personal.

For a GitHub repository, the server:
1. Checks the repository allowlist and looks up Cloudroom projects by GitHub remote metadata.
2. Reuses a matching project; duplicate matches fail rather than selecting arbitrarily.
3. If missing, registers the repository with `POST /api/v1/cloudroom/account/repo-suggestions/github`, body `{"repo":"owner/repository"}`.
4. Verifies that the returned project's GitHub remote matches, then supplies its internal ID to Cloud `thread spawn`.

The registration endpoint is internal and may change between Cloudroom versions. It can create a remote-only project or reuse/unhide an existing one.
On v142, a host caller-proof requirement can block this POST. The server returns `github_registration_requires_approval` with guidance; it never adds proof headers, changes permissions, retries, or falls back to Personal. Register the repository yourself through the trusted Cloudroom app, inspect the resulting projects, and only then resubmit the same spawn UUID and inputs.
No `project create --root`, `project source add`, or local clone/attachment command is used.
`repository_registration_used` reports whether the HTTP registration path was needed, not whether a new project was definitely created.
Registration success is not proof that Cloud can access/clone the repository; inspect later thread errors as well.
If a later step fails, registration is not rolled back; errors identify the phase and known partial changes.

Generate a UUID once per logical creation. If the outcome is uncertain because of a lost response or timeout,
reuse **the same UUID, options, and prompt**. Do not blindly create another thread with a new UUID.
The adapter uses Cloudroom's request ID handling and never retries automatically.
ID conflicts and recovery of an already-created thread follow Cloudroom's behavior.

Returns the thread ID and submission status without waiting for completion.
Successful creation does not mean initialization or the task has completed.

### thread_tell

```json
{
  "thread_id": "thr_example",
  "prompt": "Print the output of pwd && ls -la.",
  "provider": "pi",
  "model": "openai/gpt-6.2-sol",
  "reasoning_level": "high",
  "mode": "queue"
}
```

Required: `thread_id`, `prompt`. Optional: `provider`, `model`, `reasoning_level`,
and `mode` (`queue` by default, `steer`, or `auto`).

Execution order:

1. Verify the Cloud target, allowed GitHub remote (or Personal), and current execution settings. If settings must change,
   inspect the interaction list directly and block pending/resolving interactions.
2. Run `thread update` only if settings differ and the thread is idle/error with no queued messages or pending interactions.
3. Confirm the updated settings with `thread show`.
4. Send `thread tell` with explicit model and reasoning options.

A provider/model change **may replace the native agent session while retaining the Cloudroom thread and history**.
Check `settings_updated` and `native_session_may_have_changed` in the result.
Another controller or the GUI may change settings concurrently, resulting in HTTP 409 or another error.
The adapter reports these errors instead of silently resending.

The CLI does not expose an idempotency key for tell. Blindly resending after a timeout may duplicate an instruction.
A `sent` or `queued` result is not proof of task completion.
If submission fails after a settings change, the error includes `phase` and `settings_updated`. There is no automatic rollback.

### thread_get

```json
{ "thread_id": "thr_example", "after_seq": 0, "event_limit": 20 }
```

Returns thread status, resolved `github_repo` (null for Personal), CLI execution settings, latest available output, errors, and an event page.
`event_limit` is 1–100, default 20. Pass `next_after_seq` as the next call's `after_seq`.
Continue paging while `possibly_more_events=true`. This conservatively indicates a full page,
so one additional empty page is possible.

**`latest_available_output` may belong to an earlier turn.**
After submitting a prompt, correlate event `request_id` values with actual terminal/error events.
Event types and data come from the CLI. `completion_verified` is always false:
the adapter does not guarantee that a particular request succeeded merely because the thread is idle or output exists.

Observations are not an atomic snapshot. `snapshot_changed=true` indicates that the observed state changed between reads.
Check CLI execution settings together with actual responses/errors instead of trusting GUI labels alone.
An agent's self-reported model identity is not independent proof of the model used, either.

Output is limited to 16,000 characters; output errors and the last error are each limited to 8,000 characters.
Truncation is explicitly marked. Large event data is returned as a bounded JSON string preview with `data_truncated=true`.
Event sequence numbers and request IDs are preserved even when event data is truncated.

### thread_stop

```json
{ "thread_id": "thr_example" }
```

Requests a stop only. It does not archive/delete the thread or destroy the VM.
Errors such as `process unavailable` are not converted into success.
Disconnecting MCP or cancelling an MCP call also does not automatically stop remote work.

## Safeguards

- Execute an absolute executable path with an argv array, without a shell. Prompts are passed so they cannot become CLI options.
- Default CLI path: `~/.local/bin/room-cli`. `CLOUDROOM_CLI_PATH` accepts an absolute path only.
- `CLOUDROOM_SERVER_URL` accepts loopback HTTP origins only. Default: `http://127.0.0.1:39886`.
- Strip the calling Pi/Devin's `ROOM_*` and automation context, and use the configured control server.
- No Local fallback, file uploads, local checkout transfer, arbitrary CLI flags, automatic approvals, or archive/delete tools.
- GitHub registration sends JSON only to the configured loopback control server, without cookies, redirect following, or automatic retries. Its response is limited to 64 KiB.
- Default total operation deadline: 45 seconds, including repository lookup/registration and CLI calls. Configure 100–120000ms with `CLOUDROOM_TIMEOUT_MS`.
  Set the client's MCP timeout higher than this value, for example 60 seconds with the default deadline.
- CLI stdout/stderr are limited to 1 MiB per stream. Failures are returned as structured MCP errors.
  `outcome_unknown=true` means the absence of remote side effects cannot be guaranteed.
- No automatic write retries. Treat stderr and remote agent output as untrusted data.
- Exclusive OS file locks prevent simultaneous mutations of the same thread/request and competing registration of the same GitHub repository across separate MCP processes.
  A competing request fails with `operation_locked` instead of waiting or retrying.
  Independent GUI/CLI actions do not participate in these locks; Cloudroom's final errors are still reported.
- Prompts and remote output may be stored in Cloudroom, and prompts can also appear in process argv.
  Do not place credentials in prompts/options; use Cloudroom's authentication/secret mechanisms.

### Recovering locks

The default lock directory is `~/.local/state/cloudroom-mcp/locks`.
Use the same directory for Pi and Devin. Override it with an absolute `CLOUDROOM_LOCK_DIR` if needed.

A forcibly terminated process can leave a lock behind. Locks are deliberately not stolen automatically.
Inspect the pid, key, and creation time in the error's `lock_path` file.
Remove that specific file manually **only after confirming the process has exited and checking whether the remote instruction was accepted**.
Do not blindly empty the directory or delete a live process's lock.

## Troubleshooting

- **`room-cli` not found or not executable:** Launch the Cloudroom desktop app at least once so it creates `~/.local/bin/room-cli`. If your `room-cli` lives elsewhere, set `CLOUDROOM_CLI_PATH` to its absolute path.
- **Cannot reach Cloudroom (`http://127.0.0.1:39886`):** Start the Cloudroom desktop app / local control server and verify with `room-cli status --json`. If your local control server uses a different loopback port, set `CLOUDROOM_SERVER_URL`.
- **Cloud not signed in or not ready:** Run `room-cli cloud sign-in`, confirm in the browser, and check `room-cli cloud status --json`.
- **Provider or model rejected / unavailable:** Run `room-cli provider list --machine cloud --json` and `room-cli provider models <provider> --machine cloud --json`, authenticate the provider for Cloud (Step 2b), and align `CLOUDROOM_DEFAULT_PROVIDER`, `CLOUDROOM_DEFAULT_MODEL`, and `CLOUDROOM_DEFAULT_REASONING_LEVEL`.
- **`npx` or `node` not found in GUI clients:** Replace `npx` or `node` in `command` with its absolute path (e.g. from `which npx` or `which node`).
- **`repository_not_allowed`:** Configure `CLOUDROOM_ALLOWED_GITHUB_REPOS` or `CLOUDROOM_GITHUB_REPO` using `owner/repository` format, then reload/restart your MCP client.
- **`github_registration_requires_approval`:** Cloudroom rejected the internal registration POST (`caller_proof_required`). Register the repository yourself in the trusted Cloudroom app, inspect projects, and resubmit the same spawn UUID and inputs. Do not bypass caller-proof checks.
- **`pi mcp add` is unavailable:** Check `pi mcp add --help` and upgrade to a Pi version with built-in MCP support.

## GitHub sources and non-goals

This adapter does not send local cloned repositories or uncommitted files to Cloud.
Personal needs no repository or branch. For repository-backed projects, the observed Cloud initialization clones GitHub,
and an optional `base_branch` selects a remote ref.
Pushing to GitHub is needed only when you want local changes to be available to the Cloud workspace;
you do not need to push for every follow-up sent to an existing Cloud thread.
Local execution and local source synchronization are deferred features.

## Verification

On pushes to `main`, pull requests (including forks), and manual runs, the GitHub-hosted compatibility matrix
checks the source on Linux with Node.js 22.0.0 (bundled npm), 22.x (npm 10), 24.x (npm 11), and
26.x (latest npm), and on macOS with Node.js 24.x (npm 12). Each job does a clean install and runs
the full suite, including the current MCP SDK and legacy 2025-11-25 stdio handshake.
The separate published-package workflow checks the actual registry tarball, installed bin, and `npx`
on the npm 10/11/12/latest lanes, including both generations of npm JSON output. It runs weekly,
on pull requests that change its verification inputs, or on demand. Neither matrix needs Modal credentials.

The existing Modal job still runs on `main` pushes, same-repository pull requests, and manual runs.
It invokes `modal run` once to create one ephemeral app; checks and tests run in parallel in separate containers within that app.
Both use a cached Node.js 22 image with dependencies installed by `npm ci --include=dev`.
The check task runs the Python CI regression tests and `npm run check`; the test task runs `npm test`.
Both tasks finish even if one fails, and any failed build or task fails CI. New parallel tasks should
share this dispatcher/app rather than create a separate app per task. Superseded runs on the same ref are cancelled.

No GPU, Cloudroom credentials, real room-cli, or live Cloudroom services are required. Modal usage can incur costs.
Dependency auditing remains a separate manual check.

Before enabling CI, add `MODAL_TOKEN_ID` and `MODAL_TOKEN_SECRET` as repository Actions secrets,
or organization Actions secrets with access granted to this repository. Missing credentials fail the job
with a setup error. The Modal job skips fork pull requests because they cannot access these secrets;
do not use `pull_request_target` to execute untrusted PR code with credentials. Only trusted changes
should run this job, since the checked-out Python CI definition executes with the Modal token.

To run the same remote check manually from the repository root:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r ci/requirements.txt
modal setup
modal run ci/modal_ci.py::run_tests
```

Use Python 3.11 for parity with CI. `modal setup` is interactive local authentication only;
GitHub Actions uses the token secrets instead. The first run builds the image. Later runs reuse
dependency layers when unchanged. Only `package.json`, `package-lock.json`, `server.mjs`, `src/`,
`test/`, the public package documents/examples (`README.md`, `README.ko.md`, `LICENSE`, `CHANGELOG.md`, `.env.example`, `mcp.example.json`), `ci/npm_release_helpers.mjs`, `ci/modal_ci.py`, and `ci/test_modal_ci.py` are explicitly uploaded as test inputs,
not local `.env`, `.git`, or `node_modules/`. To test the dispatcher offline after installing
`ci/requirements.txt`, run `python -m unittest discover -s ci -p 'test_*.py'`; this starts no Modal app.

For local verification without Modal:

```bash
npm run check
npm test
npm audit --omit=dev
```

Tests use a fake room-cli and **do not automatically create paid Cloudroom workloads**. Packaging regression tests verify the executable metadata, version consistency, and an exact public-file allowlist, including exclusion of local index DBs, credentials, and development files.
They cover argv/context isolation, strict GitHub identifiers, repository lookup/registration and allowlists, settings update ordering,
errors/timeouts/cancellation, redirect refusal, prevention of automatic duplicate retries, locks, event pagination,
a real stdio MCP client, and the legacy handshake. Registration integration tests use a local mock HTTP server, not the real Cloudroom API.

### 0.1.1 release validation (2026-11-06)

- A packed tarball was installed with production dependencies in a clean temporary directory, without a source checkout at runtime. Its installed executable completed the four-tool flow against a fake room-cli.
- A separately authorized, paid-capable live smoke test on macOS / Node.js 26.13.0 / Cloudroom 142.0.0 / room-cli v142 used Personal with `codex`, `gpt-6.1-sol`, and `low`. Creation, unique-marker responses, a follow-up, incremental events including `turn/completed`, and stop all succeeded through the installed package's MCP executable. Stop does not delete the VM or thread. This does not validate the default Devin preset on v142.
- A real GitHub registration POST was attempted and refused with HTTP 401 `caller_proof_required`; no Cloud thread was created for that GitHub request. Successful live registration/clone remains **unverified**. Success paths and the explicit caller-proof rejection are covered by mocks; no proof bypass or automatic fallback is implemented.
- Ordinary `npm test` and CI remain offline with respect to Cloudroom: they never create paid Cloud tasks. Live tests are an explicit release-maintainer action, not part of installation or the default test suite.
