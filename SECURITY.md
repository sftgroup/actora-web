# Security Policy

## Reporting a vulnerability

Please **do not** open a public issue for security problems.

Use GitHub's private vulnerability reporting:

<https://github.com/sftgroup/actora-web/security/advisories/new>

Include the affected component (contracts / gateway / SDK / MCP / frontend /
conversation-service), the version or commit, reproduction steps, and impact.
We will acknowledge the report, assess it, and coordinate disclosure with you.

## Scope

| Component | Notes |
|---|---|
| `contracts/` | Solidity sources in this repository. Deployed contract bytecode is immutable; a source fix does not retroactively change deployed code. |
| `gateway/` | REST API, MCP server (`/mcp`, `/mcp/platform`, `/mcp/tenant`), payment-intent and receipt services. |
| `sdk/`, `mcp/` | npm packages `@actora/sdk`, `@actora/mcp`. |
| `frontend/` | Market UI and Studio. |
| `conversation-service/` | Hosted conversation/task engine. |

Out of scope: vulnerabilities in third-party dependencies (report upstream, but
tell us if our configuration makes them exploitable), social engineering, and
denial-of-service through traffic volume alone.

## Known historical issue (2026-10-02): plaintext AES keys on-chain

**Status: accepted risk, not "fixed" retroactively.** The on-chain records
described below remain publicly readable.

- On 2026-10-02 a full scan of public on-chain metadata found that **6 agents**
  on the then-active OxaChain deployment had **plaintext AES keys** written into
  public NFT metadata (5 as `aesKeyHex`, 1 as `aes_key_hex`).
- The keys were written by an old SDK path (`actora_identity_register` accepted
  `aesKeyHex` and stored it as metadata). Encryption of the payload was
  therefore moot for those agents: all 6 payloads were successfully decrypted
  during the assessment.
- **Impact was limited to test data.** All 6 payloads contained test prompts
  only; pattern scans for API keys, bearer tokens, embedded 64-hex secrets,
  `api_key|secret|password|token`, and URLs returned zero hits. No user funds
  or production credentials were involved.
- **Why it was not removed:** `IdentityRegistry` has no delete function, only an
  owner-only `updateMetadata` that overwrites the whole metadata set. Historical
  transaction calldata and `MetadataUpdated` events are permanent, so overwriting
  would only reduce current storage visibility, not erase the exposure. Owner
  keys were unavailable for 5 of the 6 agents, and one agent's payload could
  only be decrypted with its plaintext key.

**Prevention (done):**

- SDK **0.20.2** (2026-09-29) removed the `aesKeyHex` parameter and its on-chain
  write path from `actora_identity_register`; the tool schema no longer exposes
  it.
- Current publishing only writes **ECIES-wrapped** key material
  (`eciesEncryptedKey`) to chain; see `gateway/db/migrations/039_agent_payload_keys.sql`
  and `gateway/src/services/agent-payload-access.ts`.
- Tests and documentation now state that on-chain metadata is public and
  immutable: never place plaintext secrets (keys, mnemonics, API tokens) in it.

We intentionally do **not** claim the exposure was eliminated. If you depend on
those historical agents, treat their old keys as compromised and republish with
a new key.

## Git history secret scan (2026-11-05)

**Status: one live credential found in history — rotation pending.** The current
working tree is clean; the exposure is only reachable by reading old commits.

Scan performed with gitleaks v8.30.1:

```bash
# full history
gitleaks git --no-banner --redact --log-opts="--all" --exit-code 0 .
# → 857 commits, ~147.7 MB, 51 findings (generic-api-key 34, jwt 15,
#   curl-auth-header 2) across 13 commits

# current working tree, using the repo allowlist
gitleaks dir -c .gitleaks.toml --no-banner --redact --exit-code 0 .
# → ~40.9 MB, no leaks found
```

**What is real:**

- The upstream private repository's `.env` in commits `10b130263a` and
  `888158da08` (2026-07-16) contains a Pinata API key (20 chars), secret
  (64 chars) and JWT (687 chars).
- `frontend/.env.production` in commit `880c72d7d6` (2026-07-15) contains the
  same JWT. That commit **is an ancestor of the upstream `main`**, so the
  exposure is reachable by reading old commits.
- The JWT was verified **still valid** against
  `POST https://api.pinata.cloud/data/testAuthentication` (HTTP 200).
- `CONVERSATION_SERVICE.md` shows `actora-conv-internal-token-2026`; its
  sha256 does not match the production `CONVERSATION_SERVICE_TOKEN`, so it is a
  stale documentation placeholder, not a live secret.

**Why rotating Pinata is safe:** on the production host all five `PINATA_*`
variables in `frontend/.env.production` are commented out, and `gateway/.env`
contains no `PINATA_*` variable at all. Rotating the key pair does not affect
the running services.

**What is noise:** the remaining findings are public test constants — Hardhat
account #1/#2 private keys and account #3 address, the Base USDC contract
address, and the `whsec_publisher_secret_123` / `whsec_attacker_secret_456`
webhook fixtures. They are allowlisted in `.gitleaks.toml` together with build
output (`node_modules/`, `.next/`, `dist/`, `contracts/lib/`, `.ua/`,
`test-reports/`).

**Required action:**

1. **Revoke the leaked Pinata API key in the dashboard.** Its key id is
   `d1f7e06e12e348d89cde` (the `scopedKeyKey` claim of the leaked JWT); the JWT
   itself expires at `2026-11-11T12:35:32Z`, so revoking it earlier is the only
   way to close the window. This is the only item that cannot be fixed inside
   the repo.
2. A replacement key pair exists and authenticates successfully
   (`data/testAuthentication` → HTTP 200, 2026-11-05). It must be injected as an
   environment variable at deploy time and never committed; `frontend/.env.production`
   keeps placeholders only.
3. History rewriting is *not* being done: on its own it does not revoke a
   credential that has already been public, and it would rewrite `main`.
4. New commits must not add real values; `gitleaks dir -c .gitleaks.toml` runs in
   CI (`.github/workflows/ci.yml`, job `secrets`) on every push and PR.

## Operational guidance for operators and integrators

- On-chain data is permanent and public. Do not store secrets in agent metadata,
  receipts, or any contract call data.
- The platform never asks for your private key or mnemonic. Ignore anyone who
  does.
- Hosted deployments must set their own RPC, JWT, and payment credentials via
  environment variables (see the per-package `.env.example` files). Never commit
  real values.
