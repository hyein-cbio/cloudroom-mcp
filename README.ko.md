# cloudroom-mcp

[English](README.md) | [한국어](README.ko.md)

**버전 0.1.1.** [npm](https://www.npmjs.com/package/cloudroom-mcp)과 [GitHub Releases](https://github.com/hyein-cbio/cloudroom-mcp/releases)로 배포합니다. 변경 사항은 [CHANGELOG.md](CHANGELOG.md)를 참고하세요.

[MIT 라이선스](LICENSE)로 배포합니다.

`room-cli`를 감싸는 **Cloud 전용 stdio MCP 서버**입니다. 로컬 Pi/Devin이나 다른 MCP 클라이언트는 지시·조회만 수행하고, 실제 에이전트와 작업 공간은 Cloudroom Cloud VM에서 실행됩니다.

- 도구는 `thread_spawn`, `thread_tell`, `thread_get`, `thread_stop` 네 개입니다.
- Node.js 22+, 빌드 불필요. MCP SDK v2를 사용하며 `2025-11-25` legacy stdio 연결도 함께 테스트합니다.
- Cloudroom 제어 서버가 로컬에서 실행되어 있어야 합니다. **로컬 제어 서버 ≠ 로컬 에이전트 실행.**
- Cloud 인증과 선택한 provider의 인증/실행 준비는 Cloudroom에서 미리 완료해야 합니다. GitHub 접근은 저장소 프로젝트에만 필요하며 Personal에는 필요하지 않습니다.
- 이 저장소는 MCP 서버만 제공합니다. SKILL 작성이나 전역 MCP 설정 변경은 하지 않습니다.

## 목차

- [원본 프로젝트](#원본-프로젝트)
- [빠른 시작: `room-cli` 설치, 인증, MCP 서버 활성화](#빠른-시작-room-cli-설치-인증-mcp-서버-활성화)
  - [1단계: Node.js, Cloudroom, `room-cli` 설치](#1단계-nodejs-cloudroom-room-cli-설치)
  - [2단계: Cloudroom, Cloud provider, GitHub 인증](#2단계-cloudroom-cloud-provider-github-인증)
  - [3단계: 클라이언트에 MCP 서버 등록 및 활성화](#3단계-클라이언트에-mcp-서버-등록-및-활성화)
  - [4단계: MCP 서버 활성화 확인](#4단계-mcp-서버-활성화-확인)
- [호환성과 사전 준비](#호환성과-사전-준비)
- [기본값과 옵션](#기본값과-옵션)
- [도구](#도구)
- [안전장치](#안전장치)
- [문제 해결](#문제-해결)
- [GitHub 소스와 비범위](#github-소스와-비범위)
- [검증](#검증)

## 원본 프로젝트

Cloudroom과 `room-cli`: [cloudroom.dev](https://cloudroom.dev) / [davidondrej/cloudroom](https://github.com/davidondrej/cloudroom) (구 [davidondrej/cloudroom-core](https://github.com/davidondrej/cloudroom-core)).
이 저장소는 `room-cli`를 호출하는 독립적인 비공식 MCP 어댑터이며, Cloudroom 프로젝트가 관리하거나 보증하지 않습니다. CLI에 없는 GitHub 전용 프로젝트 등록만 Cloudroom 내부 HTTP API로 처리합니다.

## 빠른 시작: `room-cli` 설치, 인증, MCP 서버 활성화

**`npm`은 이 MCP 어댑터만 설치합니다.** Cloudroom, `room-cli`, provider CLI, 인증 정보는 설치하지 않으므로 아래 4단계를 순서대로 진행하세요.

### 1단계: Node.js, Cloudroom, `room-cli` 설치

1. **Node.js 22+ 설치 및 확인:**

   ```bash
   node --version
   ```

2. **Cloudroom 데스크톱 앱 설치 및 실행 (`room-cli` 포함):**
   - **`room-cli`는 단독으로 배포되는 별도 CLI 패키지가 아닙니다**(공식 `npm`·Homebrew 패키지가 없습니다). Cloudroom 데스크톱 앱 내부에 번들된 실행 파일이며 로컬 제어 서버(`http://127.0.0.1:39886`)와 통신하는 thin client이므로, 데스크톱 환경에서는 Cloudroom 앱 설치와 실행이 필수입니다.
   - [cloudroom.dev](https://cloudroom.dev) 또는 [GitHub Releases](https://github.com/davidondrej/cloudroom/releases)에서 Cloudroom을 내려받아 설치한 뒤 앱을 실행하세요.
   - Cloudroom 앱을 실행하면 자동으로 다음 두 가지가 준비됩니다:
     - 로컬 제어 서버가 `http://127.0.0.1:39886`에서 시작됩니다(`cloudroom-mcp`를 사용하는 동안 앱/제어 서버를 계속 켜 두어야 합니다).
     - `~/.local/bin/room-cli` 경로에 설치된 Cloudroom 앱 번들 내부를 가리키는 심볼릭 링크가 생성됩니다(예: macOS에서는 `/Applications/Cloudroom.app` 내부의 `room-cli`).
   - *(GUI가 없는 Linux 서버 환경에서는 데스크톱 앱 대신 [davidondrej/cloudroom](https://github.com/davidondrej/cloudroom)의 Cloudroom Core를 직접 설치해야 합니다.)*

3. **`room-cli`와 로컬 제어 서버 연결 확인:**

   ```bash
   ~/.local/bin/room-cli --version
   ~/.local/bin/room-cli status --json
   ```

   터미널에서 `room-cli` 명령을 바로 쓰려면 `~/.local/bin`을 셸 프로파일(예: `~/.zprofile` 또는 `~/.zshrc`)의 `PATH`에 추가하세요:

   ```bash
   export PATH="$HOME/.local/bin:$PATH"
   ```

   `cloudroom-mcp`는 기본적으로 `~/.local/bin/room-cli`를 사용합니다. `room-cli` 위치가 다르다면 3단계에서 `CLOUDROOM_CLI_PATH`에 실제 절대 경로를 지정하세요.

### 2단계: Cloudroom, Cloud provider, GitHub 인증

Cloud 실행을 위해서는 **필수 인증 2가지(Cloudroom Cloud 계정, Cloud 에이전트 provider)** 와 **선택 인증 1가지(GitHub — 저장소 프로젝트용)** 를 준비합니다.

#### 2-1. Cloudroom Cloud 계정 로그인 (필수)

로컬 Cloudroom 앱을 Cloudroom 계정 및 Cloud VM에 연결합니다. Cloudroom 앱(**Settings → Machines → Cloudroom account**)에서 로그인하거나 터미널에서 실행하세요:

```bash
room-cli cloud sign-in
```

명령이 출력하는 브라우저 확인 링크에서 로그인을 마친 뒤 Cloud 준비 상태를 확인합니다:

```bash
room-cli cloud status --json
```

계정이 연결되었고 Cloud 상태가 준비(ready)로 표시되는지 확인하세요.

#### 2-2. Cloud 에이전트 provider 인증 (필수)

실제 에이전트는 Cloudroom Cloud VM 안에서 동작하므로, 사용할 provider를 Cloud용으로 인증해야 합니다(로컬 CLI 로그인과는 별개입니다).

- **Pi** *(현재 소스 기본값: provider `pi`, model `openai/gpt-6.2-sol`, reasoning `high`)* — API 키를 명령 인자가 아니라 stdin으로 전달하거나 Cloudroom 앱에서 설정합니다:

  ```bash
  room-cli cloud pi key openai
  ```

  `openai` 부분은 사용할 Pi provider 이름으로 바꿀 수 있습니다.

- **Cloud Codex:**

  ```bash
  room-cli cloud codex login
  room-cli cloud codex status --json
  ```

- **Cloud Cursor:**

  ```bash
  room-cli cloud cursor login
  room-cli cloud cursor status
  ```

  *(API 키를 직접 쓰려면 `room-cli cloud cursor key`로 stdin에서 전달할 수 있습니다.)*

- **기타 provider (`acp-devin`, Claude Code 등):** Cloudroom 앱에서 Cloud 인증을 완료하세요.

Cloud VM에서 사용할 수 있는 provider와 모델 목록을 확인합니다:

```bash
room-cli provider list --machine cloud --json
room-cli provider models pi --machine cloud --json
```

> **기본 모델 사용 가능 여부 참고:** 현재 소스의 기본값은 `pi` / `openai/gpt-6.2-sol` / `high`이며, **모든 계정에서 이 모델을 사용할 수 있는 것은 아닙니다.** 또한 아래에 고정한 npm 릴리스(`0.1.1`)는 Pi 기본값 변경 이전 버전입니다. 본인 계정에 맞는 provider와 모델을 쓰려면 3단계에서 `CLOUDROOM_DEFAULT_PROVIDER`, `CLOUDROOM_DEFAULT_MODEL`, `CLOUDROOM_DEFAULT_REASONING_LEVEL`을 함께 지정하세요.

#### 2-3. GitHub 연결 (선택 — 저장소 프로젝트 전용)

저장소가 없는 Personal(`proj_personal`)만 사용한다면 이 단계는 건너뛰어도 됩니다.

GitHub 저장소를 대상으로 Cloud 스레드를 실행하려면 Cloudroom 앱 또는 CLI에서 GitHub를 연결하세요:

```bash
room-cli cloud github login
room-cli cloud github status
```

Cloud 작업 공간에는 원격에 push된 커밋만 보이며 로컬 미커밋 파일은 전송되지 않습니다. Cloudroom v142에서는 아직 등록되지 않은 저장소를 Cloudroom 앱에서 먼저 등록해야 할 수 있습니다([호환성과 사전 준비](#호환성과-사전-준비) 참고).

### 3단계: 클라이언트에 MCP 서버 등록 및 활성화

`cloudroom-mcp`는 별도 백그라운드 데몬으로 띄우는 서버가 아니라, MCP 클라이언트가 **stdio** 자식 프로세스로 자동 실행합니다. 사용 중인 클라이언트에 맞는 방법을 선택하세요.

#### 방법 A: Pi (내장 MCP 사용)

이 저장소는 Pi 확장/패키지가 아니라 외부 MCP 서버이므로 `pi install`은 필요하지 않습니다.

Personal만 사용하려면:

```bash
pi mcp add room --exposure direct -- npx --yes cloudroom-mcp@0.1.1
pi mcp list
```

Personal을 기본값으로 유지하면서 특정 GitHub 저장소를 허용하려면 **대신** `--env`를 붙여 등록합니다:

```bash
pi mcp add room --exposure direct \
  --env CLOUDROOM_ALLOWED_GITHUB_REPOS=owner/repository \
  -- npx --yes cloudroom-mcp@0.1.1
pi mcp list
```

자주 쓰는 옵션:
- 기본 저장소 지정(자동 허용 포함): `--env CLOUDROOM_GITHUB_REPO=owner/repository`
- 기본 provider/model/reasoning 또는 `room-cli` 경로 변경: `--env KEY=VALUE` 반복 지정([환경 변수 목록](#환경-변수-목록) 참고)
- 프로젝트별 등록: **작업할 코딩 프로젝트 디렉터리**에서 `pi mcp add room --local ...` 실행 → 해당 프로젝트의 `.pi/mcp.json`에 저장(Pi에서 프로젝트를 신뢰한 뒤 로드됨)
- 수동 편집: [mcp.example.json](mcp.example.json)을 `~/.pi/agent/mcp.json`에 병합(Pi 전용 `"exposure": "direct"`와 `"timeout": 60` 포함)

Pi 참고 사항:
- `--exposure direct`는 네 도구를 모델에 직접 노출합니다.
- `pi mcp add room`은 `~/.pi/agent/mcp.json`에 기록되며, 기존 `room` entry가 있으면 교체합니다(다른 이름의 서버 설정은 유지). 재등록 전 기존 설정을 먼저 확인하세요.
- 이미 열려 있는 Pi 세션에 변경 사항을 반영하려면:

  ```text
  /reload
  /mcp
  ```

#### 방법 B: 일반 MCP 클라이언트 (`mcpServers` JSON)

`mcpServers` JSON 형식을 쓰는 클라이언트(예: Claude Desktop, Cursor, Windsurf, Antigravity 등)에서는 다른 서버 설정을 덮어쓰지 않도록 아래 버전 고정 entry를 기존 설정에 병합합니다:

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

GitHub 저장소를 허용하거나 기본 provider/모델을 지정하려면 `room` entry에 `env` 객체를 추가합니다:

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

클라이언트 설정 시 주의 사항:
- **clone이나 전역 설치 불필요:** `npx`는 첫 실행 시 npm 레지스트리에 접근해야 합니다. 업그레이드는 고정 버전을 명시적으로 바꾸는 방식입니다.
- **`room-cli`가 아니라 `cloudroom-mcp`(또는 `server.mjs`)를 등록하세요:** `room-cli` 자체는 MCP 프로토콜을 처리하지 않습니다.
- **stdio 전용:** HTTP/SSE MCP 서버로 등록하거나 `http://127.0.0.1:39886`을 MCP URL로 넣으면 안 됩니다.
- **`command`와 `args`:** `command`는 실행 파일 하나, `args`는 셸 문자열이 아닌 인자 배열입니다. GUI 클라이언트가 `PATH`에서 `npx`를 찾지 못하면 `which npx`로 확인한 절대 경로를 넣으세요.
- **Timeout:** 클라이언트가 서버별 MCP timeout을 지원하면 서버 기본 deadline인 45초보다 길게(예: **60초**) 설정하세요(단위는 클라이언트 문서를 따릅니다).
- **다른 설정 형식:** `mcpServers` 대신 `servers`나 TOML을 쓰는 클라이언트는 같은 실행 파일·인자·`env` 값을 해당 클라이언트 형식에 맞춰 넣으세요.
- 설정 수정 후에는 클라이언트의 MCP 연결을 **재시작하거나 새로고침**하세요.

#### 방법 C: 소스 checkout으로 실행 (개발·오프라인 용도)

저장소를 안정적인 로컬 경로에 clone하고 의존성을 한 번 설치합니다:

```bash
git clone https://github.com/hyein-cbio/cloudroom-mcp.git
cd cloudroom-mcp
npm ci
```

빌드, npm 전역 설치, 별도 백그라운드 서비스는 필요 없습니다. `node`로 `server.mjs`를 등록하세요:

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

인라인 `env` 대신 `.env` 파일을 쓰려면 `.env.example`을 `.env`로 복사해 수정한 뒤 `--env-file`을 넘기세요:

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

- Pi에서 소스 checkout 방식을 쓰려면 `npx --yes cloudroom-mcp@0.1.1` 대신 `node /absolute/path/to/cloudroom-mcp/server.mjs`를 지정하세요(`.env` 파일 사용 시 `node`와 `server.mjs` 사이에 `--env-file=/absolute/path/to/cloudroom-mcp/.env` 추가).
- `node server.mjs`나 `npm start`는 `.env`를 자동으로 읽지 않습니다. `--env-file`을 넘기거나 프로세스 환경 변수로 전달해야 합니다.
- GUI 클라이언트가 `node`를 찾지 못하면 `node` 실행 파일의 절대 경로를 사용하세요.

### 4단계: MCP 서버 활성화 확인

1. **클라이언트에서 도구 인식 확인:**
   `room` 서버가 연결되고 아래 4개 도구가 모두 표시되는지 확인하세요:
   - `thread_spawn`
   - `thread_tell`
   - `thread_get`
   - `thread_stop`

   Pi에서는 prefix가 붙어 `mcp__room__thread_spawn`, `mcp__room__thread_tell`, `mcp__room__thread_get`, `mcp__room__thread_stop`으로 보입니다. `pi mcp list`(또는 Pi 내부의 `/mcp`)로 연결 상태와 오류를 확인할 수 있습니다.
   도구 목록을 확인하는 것만으로는 Cloud 스레드가 생성되거나 과금이 발생하지 않습니다.

2. **수동 실행 점검 (선택):**
   클라이언트에서 연결이 안 될 때는 터미널에서 직접 실행해 시작 오류를 확인할 수 있습니다:

   ```bash
   npx --yes cloudroom-mcp@0.1.1
   ```

   *(소스 실행 시 `node --env-file=.env server.mjs`)*
   - **정상 시작:** 오류 없이 stdin의 MCP JSON-RPC 입력을 기다립니다(`Ctrl+C`로 종료). stdout에는 MCP JSON-RPC만, stderr에는 로그와 시작 오류만 출력됩니다.
   - **설정 오류:** 환경 변수가 잘못됐거나 `room-cli`가 없거나 실행 불가하면 stderr에 `[cloudroom-mcp] Startup failed: ...`를 출력하고 즉시 종료합니다.

## 호환성과 사전 준비

- Node.js **22+**. CI는 Linux와 macOS에서 Node.js 22·24·26을 검사합니다. 실제 Cloudroom 검증은 별도로 진행합니다.
- 릴리즈 검증 환경은 **Cloudroom 142.0.0 / room-cli v142**입니다. 확인한 버전이며, 모든 이전·이후 버전의 동작을 보장하는 최소 버전 표기는 아닙니다.
- 로컬 제어 서버 실행, Cloud 준비, 선택한 provider의 인증이 필요합니다. `room-cli --version`, `room-cli status --json`, `room-cli cloud status --json`으로 확인하세요.
- GitHub 작업에는 Cloudroom의 GitHub 접근 권한도 필요합니다. push된 원격 소스만 사용할 수 있고 로컬 미커밋 파일은 전달되지 않습니다.
- **v142의 알려진 제한:** 아직 없는 GitHub 프로젝트의 자동 등록이 `caller_proof_required`로 거부될 수 있습니다. 이 어댑터는 caller proof를 위조하지 않습니다. 사용자가 신뢰하는 Cloudroom 앱에서 저장소를 먼저 등록하고 프로젝트를 확인한 뒤 같은 spawn UUID·입력으로 다시 요청하세요. 일치하는 기존 프로젝트는 등록 API를 쓰지 않으며 Personal에도 필요 없습니다.
- GitHub 등록은 변경 가능한 내부 API를 사용하므로 Cloudroom 업데이트 후 호환성을 다시 확인하세요. 신뢰하지 않는 로컬 제어 서버에는 연결하지 마세요.
- 현재 소스의 기본값은 Pi / OpenAI GPT-6.2 Sol / `high`입니다. **모든 계정에서 이 모델을 사용할 수 있는 것은 아닙니다.** 계정에 맞게 `CLOUDROOM_DEFAULT_PROVIDER`·`CLOUDROOM_DEFAULT_MODEL`·`CLOUDROOM_DEFAULT_REASONING_LEVEL`을 함께 설정하세요. 위에 고정한 npm 버전(`0.1.1`)은 이 변경 전 릴리스이므로, 해당 버전에서 Pi 프리셋을 쓰려면 환경 변수 세 개를 명시하세요.

## 기본값과 옵션

### 실행 기본값

| 항목 | 기본값 | 변경 방법 |
|---|---|---|
| `machine` | `cloud` | 현재 Cloud만 허용. Local/native 실행은 의도적으로 제외 |
| `base_branch` | 생략 | 저장소 프로젝트에서만 spawn 입력 또는 `CLOUDROOM_DEFAULT_BASE_BRANCH`; Personal에는 전달하지 않음 |
| `provider` (에이전트) | `pi` | spawn/tell 입력 또는 `CLOUDROOM_DEFAULT_PROVIDER` |
| `model` | `openai/gpt-6.2-sol` | spawn/tell 입력 또는 `CLOUDROOM_DEFAULT_MODEL` |
| `reasoning_level` | `high` | spawn/tell 입력 또는 `CLOUDROOM_DEFAULT_REASONING_LEVEL` |
| `github_repo` | 생략 → Personal(내부 ID는 `proj_personal`) | 선택적 `CLOUDROOM_GITHUB_REPO`; 도구에는 허용된 GitHub `owner/repository`만 지정 가능 |

### 환경 변수 목록

모든 환경 변수는 선택 사항입니다. MCP 클라이언트의 `env` 객체, `pi mcp add --env`, 또는 `--env-file=.env`([.env.example](.env.example) 참고)로 전달할 수 있습니다.

| 변수 | 기본값 | 설명 |
|---|---|---|
| `CLOUDROOM_GITHUB_REPO` | 미설정 (Personal) | 기본 GitHub 저장소(`owner/repository`), 자동으로 허용 목록에 포함 |
| `CLOUDROOM_ALLOWED_GITHUB_REPOS` | 미설정 | 추가로 허용할 GitHub `owner/repository` 목록(쉼표 구분, Personal은 항상 허용) |
| `CLOUDROOM_CLI_PATH` | `~/.local/bin/room-cli` | `room-cli` 실행 파일의 절대 경로 |
| `CLOUDROOM_SERVER_URL` | `http://127.0.0.1:39886` | 로컬 Cloudroom 제어 서버의 loopback HTTP origin (자격 증명·경로·쿼리·해시 불가) |
| `CLOUDROOM_DEFAULT_BASE_BRANCH` | 미설정 | 저장소 프로젝트의 기본 원격 브랜치 (Personal에서는 무시) |
| `CLOUDROOM_DEFAULT_PROVIDER` | `pi` | 기본 Cloudroom provider(에이전트 하네스) |
| `CLOUDROOM_DEFAULT_MODEL` | `openai/gpt-6.2-sol` | 기본 모델 ID |
| `CLOUDROOM_DEFAULT_REASONING_LEVEL` | `high` | 기본 reasoning 수준 |
| `CLOUDROOM_TIMEOUT_MS` | `45000` | 요청별 전체 deadline(ms, `100`–`120000`) |
| `CLOUDROOM_LOCK_DIR` | `~/.local/state/cloudroom-mcp/locks` | 프로세스 간 잠금 디렉터리 절대 경로 |

### 저장소 및 실행 규칙

`CLOUDROOM_GITHUB_REPO`가 없거나 공백이면 Personal을 선택합니다. 기본 저장소는 자동으로 허용되며,
추가 저장소는 `CLOUDROOM_ALLOWED_GITHUB_REPOS`에 쉼표로 구분해 지정합니다. 둘 다 없으면 Personal만 허용됩니다.
`get/tell/stop`은 Cloud 여부와 프로젝트의 현재 GitHub remote를 확인하며, 이름이나 기억해 둔 프로젝트 ID만으로 허용하지 않습니다.

저장소 입력은 `owner/repository` 형식만 받습니다. URL·SSH clone 문자열·`.git` 접미사·프로젝트 ID·이름·로컬 경로는 거부합니다.
대소문자는 구분하지 않습니다. 잘못되었거나 접근할 수 없는 저장소를 Personal이나 로컬 실행으로 대체하지 않습니다.
이전 `project` 도구 인자와 비어 있지 않은 `CLOUDROOM_PROJECT_ID` / `CLOUDROOM_ALLOWED_PROJECT_IDS` 설정도 거부하므로 GitHub 식별자로 바꿔야 합니다.

Personal에는 저장소가 없으므로 서버의 branch 기본값도 적용하지 않습니다. Personal에 `base_branch`를 명시하면 CLI 호출 전에 오류를 반환합니다.
저장소 프로젝트에서는 branch를 생략하면 Cloudroom 자체 기본값을 사용하며, `CLOUDROOM_DEFAULT_BASE_BRANCH`로 덮어쓸 수 있습니다.

**LLM은 사용자의 지시에 따라 옵션을 지정할 수 있습니다.** 도구 설명과 서버 instructions에 기본값도 제공됩니다.
생략한 실행 옵션은 기존 스레드 설정이 아니라 **서버 기본값**으로 해석합니다.
다른 provider를 선택할 때는 호환되는 `model`·`reasoning_level`도 함께 지정하세요.
provider별 유효 모델은 Cloudroom/해당 provider가 최종 검증합니다. 모델 이름을 추측해 변환하지 않습니다.

Cloudroom의 `--provider pi`는 Pi 에이전트를 선택하고, `--model openai/gpt-6.2-sol`의 `openai/`는 Pi 안에서 OpenAI 제공자를 선택합니다.
Thinking 기본값은 `--reasoning-level high`로 명시해 전달합니다. Devin은 호환되는 모델과 함께 `acp-devin`으로 계속 선택할 수 있습니다.

Cloud는 full permissions로 실행합니다. 이 서버의 입력 검증은 원격 에이전트를 제한된 sandbox 권한으로 바꾸지 않습니다.
요청 실행은 계정의 모델/Cloud 사용량을 소비할 수 있습니다.

## 도구

### thread_spawn

```json
{
  "request_id": "b8f7774e-6e7c-42d8-bd16-35b2a3adc22e",
  "prompt": "저장소를 살펴보고 테스트 구성을 요약하세요.",
  "title": "GitHub 저장소 확인",
  "github_repo": "owner/repository",
  "machine": "cloud",
  "provider": "pi",
  "model": "openai/gpt-6.2-sol",
  "reasoning_level": "high"
}
```

필수: `request_id`(UUID), `prompt`. 선택: `title`, `github_repo`, 위 실행 옵션.
서버 기본 저장소를 설정하지 않고 `github_repo`를 생략하면 Personal에서 작업합니다.

GitHub 저장소를 지정하면 서버가 다음 순서로 처리합니다:
1. 저장소 허용 목록을 확인하고 Cloudroom 프로젝트의 GitHub remote 메타데이터로 검색합니다.
2. 일치하는 프로젝트가 있으면 재사용합니다. 여러 개면 임의로 고르지 않고 오류를 반환합니다.
3. 없으면 `POST /api/v1/cloudroom/account/repo-suggestions/github`에 `{"repo":"owner/repository"}`를 보내 등록합니다.
4. 반환된 프로젝트의 GitHub remote를 재확인한 뒤 내부 ID를 Cloud `thread spawn`에 전달합니다.

등록 endpoint는 내부 API이므로 Cloudroom 버전에 따라 바뀔 수 있습니다. 로컬 source 없는 프로젝트를 생성하거나 기존 프로젝트를 재사용·숨김 해제할 수 있습니다.
v142에서는 호스트 caller proof 요구로 POST가 차단될 수 있습니다. 서버는 안내와 함께 `github_registration_requires_approval`을 반환하며, proof 헤더 추가·권한 변경·자동 재시도·Personal fallback을 하지 않습니다. 사용자가 신뢰하는 Cloudroom 앱에서 저장소를 직접 등록하고 프로젝트를 확인한 뒤에만 같은 spawn UUID·입력으로 다시 요청하세요.
`project create --root`, `project source add`, 로컬 clone·연결 명령은 호출하지 않습니다.
`repository_registration_used`는 HTTP 등록 경로를 사용했는지를 뜻하며, 반드시 새 프로젝트가 생성되었다는 뜻은 아닙니다.
등록 성공이 Cloud의 저장소 접근·clone 성공까지 보장하지는 않으므로 이후 스레드 오류도 확인해야 합니다.
후속 단계가 실패해도 등록을 자동으로 되돌리지 않으며, 오류에 실패 단계와 확인된 부분 변경을 포함합니다.

하나의 논리적 생성마다 UUID를 한 번 생성합니다. 응답 유실·타임아웃으로 결과가 불명확하면
**같은 UUID와 같은 옵션·프롬프트**를 사용하세요. 새 UUID로 무작정 재생성하지 마세요.
Cloudroom의 request ID 처리를 사용하며, 서버는 자동 재시도하지 않습니다.
동일 ID의 충돌 처리와 이미 생성된 스레드 복구는 Cloudroom의 동작에 따릅니다.

스레드 ID와 접수 상태를 즉시 반환합니다. 생성 성공은 초기화나 작업 완료를 의미하지 않습니다.

### thread_tell

```json
{
  "thread_id": "thr_example",
  "prompt": "pwd && ls -la 의 결과를 출력하세요.",
  "provider": "pi",
  "model": "openai/gpt-6.2-sol",
  "reasoning_level": "high",
  "mode": "queue"
}
```

필수: `thread_id`, `prompt`. 선택: `provider`, `model`, `reasoning_level`, `mode`(`queue` 기본, `steer`, `auto`).

순서:
1. Cloud 여부·허용된 GitHub remote 또는 Personal·현재 실행 설정 확인. 변경이 필요하면 interaction 목록도 직접 조회해 pending/resolving 상태를 차단.
2. 요청 설정이 다르면, idle/error이며 큐·pending interaction이 없는 경우에만 `thread update`.
3. 변경된 설정을 `thread show`로 재확인.
4. `thread tell`에 모델·reasoning을 명시해 전송.

모델/provider 변경은 **Cloudroom 스레드와 이력을 유지해도 내부 에이전트 세션을 교체할 수 있습니다.**
반환값 `settings_updated`, `native_session_may_have_changed`를 확인하세요.
다른 제어기나 GUI가 설정을 바꾸면 HTTP 409 등이 날 수 있습니다. 숨겨서 재전송하지 않습니다.

tell에는 CLI에서 제공하는 idempotency key가 없습니다. 타임아웃 뒤 무작정 재전송하면 중복 지시가 될 수 있습니다.
결과가 `sent` 또는 `queued`여도 작업이 끝난 것은 아닙니다.
설정 변경 후 전송이 실패하면 오류에 `phase`·`settings_updated`를 포함합니다. 자동 rollback도 하지 않습니다.

### thread_get

```json
{ "thread_id": "thr_example", "after_seq": 0, "event_limit": 20 }
```

상태·확인된 `github_repo`(Personal은 null)·CLI 실행 설정·최신 출력·오류·이벤트 페이지를 반환합니다.
`event_limit`은 1–100, 기본 20. `next_after_seq`를 다음 조회의 `after_seq`로 넘깁니다.
`possibly_more_events=true`이면 계속 페이지를 읽으세요. 페이지가 꽉 찼다는 보수적인 표시이므로 빈 페이지가 한 번 더 나올 수 있습니다.

**`latest_available_output`은 이전 턴 결과일 수 있습니다.**
새 프롬프트 뒤에는 이벤트의 `request_id`와 실제 종료/오류 이벤트를 연결해 판정하세요.
이벤트의 종류와 data는 CLI가 반환한 것을 사용합니다. `completion_verified`는 항상 false이며,
이 어댑터가 `idle`이나 출력 존재만으로 특정 요청의 성공을 보증하지 않는다는 뜻입니다.

관측은 원자적 snapshot이 아닙니다. 전후 상태가 바뀌면 `snapshot_changed=true`로 표시합니다.
CLI 실행 설정과 실제 응답/오류를 같이 보고 GUI label만 신뢰하지 마세요.
에이전트의 모델 자기보고 역시 독립적인 모델 실행 증명은 아닙니다.

출력은 16,000자, 출력/마지막 오류는 각각 8,000자로 제한하고 절단 여부를 표시합니다.
큰 이벤트 data는 제한된 JSON 문자열 preview와 `data_truncated=true`로 반환합니다.
개별 이벤트 data가 절단되어도 이벤트 seq와 request ID는 유지합니다.

### thread_stop

```json
{ "thread_id": "thr_example" }
```

작업 중지 요청만 합니다. archive/delete/VM 삭제를 하지 않습니다.
`process unavailable` 같은 오류도 성공으로 바꾸지 않습니다.
MCP 연결 종료나 MCP 호출 취소도 원격 작업을 자동 중지하지 않습니다.

## 안전장치

- shell 없이 절대 경로 executable + argv 배열로 호출. prompt는 옵션으로 해석되지 않게 전달.
- CLI 경로 기본 `~/.local/bin/room-cli`. `CLOUDROOM_CLI_PATH`로 절대 경로만 설정 가능.
- `CLOUDROOM_SERVER_URL`은 loopback HTTP origin만 허용. 기본 `http://127.0.0.1:39886`.
- 호출한 Pi/Devin의 `ROOM_*`·automation 문맥을 제거하고 지정된 제어 서버만 사용.
- Local fallback, 파일 업로드, 로컬 checkout 전송, 임의 CLI 플래그, 자동 승인, archive/delete 도구 없음.
- GitHub 등록은 지정한 loopback 제어 서버에 JSON으로만 요청하며 쿠키·redirect 추적·자동 재시도를 사용하지 않습니다. 응답은 64 KiB로 제한합니다.
- 저장소 조회·등록과 CLI 호출을 합친 요청별 전체 deadline은 기본 45초입니다. `CLOUDROOM_TIMEOUT_MS`로 100–120000ms 설정 가능.
  클라이언트의 MCP timeout은 이 값보다 길게 설정하세요(예: 60초).
- CLI stdout/stderr는 stream별 1 MiB 제한. 오류를 structured MCP error로 반환.
  `outcome_unknown=true`는 원격 부작용이 없었다고 단정할 수 없다는 뜻.
- 자동 write 재시도 없음. stderr/에이전트 응답은 신뢰할 수 없는 데이터로 취급.
- thread/request 및 GitHub 저장소별 OS exclusive 파일 잠금으로 별도 MCP 프로세스 간 동시 변경과 중복 등록 경쟁도 차단합니다.
  잠금 중 두 번째 요청은 대기/재시도하지 않고 `operation_locked` 오류를 반환.
  별도의 GUI/CLI 조작은 이 잠금에 참여하지 않으므로 최종 Cloudroom 오류도 그대로 보고.
- 프롬프트와 원격 출력은 Cloudroom에 저장될 수 있으며 process argv에서도 보일 수 있습니다.
  자격 증명은 프롬프트/옵션에 넣지 말고 Cloudroom의 인증/secret 경로를 사용하세요.

### 잠금 복구

기본 잠금 경로는 `~/.local/state/cloudroom-mcp/locks`.
Pi/Devin 양쪽에서 같은 경로를 사용하세요. 필요하면 절대 경로 `CLOUDROOM_LOCK_DIR`로 변경합니다.

프로세스가 강제 종료되면 잠금이 남을 수 있습니다. 안전을 위해 자동으로 빼앗지 않습니다.
`operation_locked` 오류의 `lock_path` 파일에서 pid·key·생성 시각을 확인하고,
**해당 프로세스가 종료됐으며 원격 지시가 접수됐는지도 확인한 뒤에만** 그 잠금 파일을 직접 제거하세요.
잠금 디렉터리를 무작정 비우거나 살아 있는 프로세스의 잠금을 삭제하지 마세요.

## 문제 해결

- **`room-cli`가 없거나 실행 불가:** Cloudroom 데스크톱 앱을 한 번 이상 실행해 `~/.local/bin/room-cli`가 생성되었는지 확인하세요. 다른 경로에 있다면 `CLOUDROOM_CLI_PATH`에 실제 절대 경로를 설정하세요.
- **Cloudroom에 연결할 수 없음(`http://127.0.0.1:39886`):** Cloudroom 데스크톱 앱(로컬 제어 서버)을 실행하고 `room-cli status --json`으로 확인하세요. 다른 loopback 포트를 쓴다면 `CLOUDROOM_SERVER_URL`을 맞추세요.
- **Cloud 미로그인 또는 미준비:** `room-cli cloud sign-in`으로 브라우저 로그인을 완료하고 `room-cli cloud status --json`을 확인하세요.
- **provider 또는 모델 오류/미지원:** `room-cli provider list --machine cloud --json`과 `room-cli provider models <provider> --machine cloud --json`으로 사용 가능한 항목을 확인하고, Cloud용 provider 인증(2-2단계)과 `CLOUDROOM_DEFAULT_PROVIDER`·`CLOUDROOM_DEFAULT_MODEL`·`CLOUDROOM_DEFAULT_REASONING_LEVEL` 설정을 맞추세요.
- **GUI 클라이언트에서 `npx` 또는 `node`를 찾지 못함:** `command`에 `which npx` 또는 `which node`로 확인한 절대 경로를 지정하세요.
- **`repository_not_allowed`:** `CLOUDROOM_ALLOWED_GITHUB_REPOS` 또는 `CLOUDROOM_GITHUB_REPO`를 `owner/repository` 형식으로 설정하고 MCP 클라이언트를 새로고침/재시작하세요.
- **`github_registration_requires_approval`:** Cloudroom이 내부 등록 POST를 `caller_proof_required`로 거부했습니다. 신뢰하는 Cloudroom 앱에서 저장소를 직접 등록하고 프로젝트를 확인한 뒤 같은 spawn UUID·입력으로 다시 요청하세요. caller proof 검증을 우회하지 마세요.
- **`pi mcp add`를 지원하지 않음:** `pi mcp add --help`를 확인하고 내장 MCP를 지원하는 Pi 버전으로 업데이트하세요.

## GitHub 소스와 비범위

이 어댑터는 로컬 cloned repo나 미커밋 파일을 Cloud로 보내지 않습니다.
Personal에는 저장소와 branch가 필요 없습니다. 저장소 프로젝트에서 관찰한 Cloud 초기화는 GitHub clone 방식이며,
선택적인 `base_branch`는 원격에 있는 ref를 지정합니다.
로컬에서 개발 중인 변경분을 전달하려는 경우에만 GitHub push 등이 필요합니다.
기존 Cloud 스레드에 follow-up을 보낼 때마다 push하는 것은 아닙니다.
로컬 실행·로컬 소스 동기화는 후순위 기능으로 남겨둡니다.

## 검증

GitHub Actions 호환성 매트릭스는 `main` push, fork를 포함한 PR, 수동 실행에서 동작합니다.
Linux에서는 Node.js 22.0.0(번들 npm), 22.x(npm 10), 24.x(npm 11), 26.x(최신 npm)를,
macOS에서는 Node.js 24.x(npm 12)를 검사합니다. 각 조합에서 의존성을 새로 설치하고
현재 MCP SDK와 기존 2025-11-25 stdio 연결을 포함한 전체 테스트를 실행합니다.
별도의 공개 패키지 검증은 npm 10·11·12·최신 조합에서 레지스트리 tarball, 설치된 실행 파일,
`npx`를 확인하며 npm JSON의 구형·신형 형식을 모두 검증합니다. 매주, 관련 파일 변경 PR,
또는 수동으로 실행합니다. 두 매트릭스에는 Modal 인증 정보가 필요하지 않습니다.

기존 Modal 작업은 `main` push, 동일 저장소 PR, 수동 실행에서 그대로 동작합니다.
`modal run`을 한 번만 호출해 임시 앱 하나를 만들고, 별도 컨테이너에서 검사와 테스트를 병렬 실행합니다.
두 작업은 `npm ci --include=dev`로 의존성을 설치·캐시한 Node.js 22 이미지를 사용합니다.
검사 작업은 Python CI 회귀 테스트와 `npm run check`, 테스트 작업은 `npm test`를 수행합니다.
한 작업이 실패해도 나머지는 끝까지 실행하며, 빌드나 작업 하나라도 실패하면 CI가 실패합니다.
병렬 작업을 추가할 때도 작업마다 앱을 만들지 않고 이 디스패처와 앱을 공유하는 방식을 기본으로 합니다.
같은 ref에서 새 실행이 시작되면 이전 실행은 취소합니다.

GPU, Cloudroom 인증 정보, 실제 room-cli나
Cloudroom 서비스는 필요하지 않습니다. Modal 사용 비용은 발생할 수 있습니다.
의존성 보안 감사는 별도의 수동 검사로 유지합니다.

CI를 사용하기 전에 저장소 Actions secrets에 `MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET`을 등록하거나,
이 저장소에 접근을 허용한 organization Actions secrets를 설정합니다. 토큰이 없으면 설정 오류로 실패합니다.
외부 fork PR은 secrets에 접근할 수 없어 Modal 작업만 건너뜁니다. 이를 우회하기 위해
`pull_request_target`에서 신뢰하지 않는 PR 코드를 인증 정보와 함께 실행하면 안 됩니다.
checkout한 Python CI 정의가 Modal 토큰에 접근할 수 있으므로, 이 작업은 신뢰할 수 있는 변경에만 실행해야 합니다.

저장소 루트에서 같은 원격 검사를 직접 실행하려면:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r ci/requirements.txt
modal setup
modal run ci/modal_ci.py::run_tests
```

CI와 동일한 환경에는 Python 3.11을 사용합니다. `modal setup`은 로컬 대화형 인증용이며,
GitHub Actions는 대신 secrets의 토큰을 사용합니다. 첫 실행은 이미지를 빌드하고, 이후에는
변경되지 않은 의존성 레이어를 재사용합니다. 테스트 입력으로 명시적으로 업로드하는 파일은
`package.json`, `package-lock.json`, `server.mjs`, `src/`, `test/`,
공개 패키지 문서·예제(`README.md`, `README.ko.md`, `LICENSE`, `CHANGELOG.md`, `.env.example`, `mcp.example.json`),
`ci/npm_release_helpers.mjs`, `ci/modal_ci.py`, `ci/test_modal_ci.py`뿐입니다. 로컬 `.env`, `.git`, `node_modules/`는 업로드하지 않습니다.
`ci/requirements.txt` 설치 후 `python -m unittest discover -s ci -p 'test_*.py'`로
디스패처를 오프라인 검증할 수 있으며, 이 명령은 Modal 앱을 생성하지 않습니다.

Modal 없이 로컬에서 검증하려면:

```bash
npm run check
npm test
npm audit --omit=dev
```

테스트는 fake room-cli를 사용하며 **유료 Cloudroom 작업을 자동 생성하지 않습니다.** 패키징 회귀 테스트는 실행 파일 메타데이터·버전 일치·정확한 공개 파일 목록을 검사하고, 로컬 인덱스 DB·인증 정보·개발 파일의 포함을 차단합니다.
argv/문맥 분리, 엄격한 GitHub 식별자, 저장소 조회·등록과 허용 목록, 설정 변경 순서,
오류/타임아웃/취소, redirect 차단, 중복 자동 재시도 방지, 잠금, 이벤트 pagination,
실제 stdio MCP client와 legacy handshake를 검증합니다. 등록 통합 테스트는 실제 Cloudroom API 대신 로컬 가짜 HTTP 서버를 사용합니다.

### 0.1.1 릴리즈 검증 (2026-11-06)

- tarball을 깨끗한 임시 디렉터리에 프로덕션 의존성만으로 설치하고, 실행 시 소스 checkout에 의존하지 않는 설치 실행 파일로 fake room-cli의 네 도구 흐름을 확인했습니다.
- 별도로 승인된 실제 Cloud 검증은 macOS / Node.js 26.13.0 / Cloudroom 142.0.0 / room-cli v142에서 Personal과 `codex`·`gpt-6.1-sol`·`low`를 사용했습니다. 설치 패키지의 MCP 실행 파일을 통해 생성, 고유 표식 응답, 추가 지시, `turn/completed`를 포함한 이벤트 조회, 중지가 모두 성공했습니다. 중지는 VM·스레드 삭제가 아니며, 이 결과가 v142의 기본 Devin 프리셋을 검증한 것은 아닙니다.
- 실제 GitHub 등록 POST는 HTTP 401 `caller_proof_required`로 거부됐고, 해당 요청으로 Cloud 스레드는 생성되지 않았습니다. 등록·clone의 실제 성공은 **미검증**입니다. 성공 경로와 caller proof 거부 처리는 mock으로 검증하며, proof 우회나 자동 fallback은 구현하지 않습니다.
- 일반 `npm test`와 CI는 Cloudroom 작업을 만들지 않습니다. 비용이 발생할 수 있는 실제 Cloud 검증은 설치나 기본 테스트에 포함하지 않고 릴리즈 담당자가 명시적으로 수행합니다.
