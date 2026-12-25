---
title: "Set Up the Salesforce B2C CLI and MCP Server for Claude Code"
subtitle: "One API client, two config files and one plugin. Then your coding agent can read your sandbox, and only change what you allow."
summary: "A step by step guide to connecting the Salesforce B2C CLI and MCP server to Claude Code, Cursor, Copilot, Codex and Gemini, with diagrams, safe defaults and fixes for common errors."
category: "E-Commerce"
extraCategories: ["SFCC", "AI Engineering"]
tags: ["SFCC", "MCP", "Claude Code", "SCAPI", "Developer Tools"]
date: "2026-12-25"
coverImage: "/assets/images/blogs/b2c-cli-mcp-setup.webp?v=2"
author: "Gaurav Kumar"
featured: true
visible: true
draft: false
relatedPosts: ["ocapi-vs-scapi", "structured-outputs-llm-features"]
---

A coding agent can write a controller without ever seeing your sandbox. It cannot tell you why last night's job failed, which code version is active or which cartridge path a site uses. For that it needs a connection.

Salesforce provides two tools for this. The **B2C CLI** (`b2c`) runs commerce operations from a terminal. The **B2C MCP server** offers similar operations to an AI assistant as tools it can call. MCP stands for [Model Context Protocol](https://modelcontextprotocol.io/docs/getting-started/intro), an open standard for connecting assistants to outside systems.

This guide sets up both against one development sandbox. The main path uses Claude Code, and [Step 6](#step-6-connect-cursor-copilot-codex-or-gemini) covers the other agents.

:::note Versions and placeholders
The commands were checked on 25 December 2026 against B2C CLI 2.19.0 and B2C MCP 3.20.0. Every ID, hostname and secret below is a placeholder. Replace `abcd_001` and `abcd-001` with your own sandbox values.
:::

## How the pieces connect

Both tools read the same two files from your project folder. Set the files up once and every tool can use them.

```mermaid
flowchart TB
    You([You]) -->|ask| Agent[Claude Code or another agent]
    You -->|type commands| CLI[B2C CLI]
    Agent --> MCP[B2C MCP server]
    FILES[.env and dw.json] -. settings .-> MCP
    FILES -. settings .-> CLI
    MCP --> SB[(Your sandbox)]
    CLI --> SB
    classDef focus fill:#5B3BD6,stroke:#C9BFFF,color:#FFFFFF
    class Agent,MCP focus
```

Three kinds of credential appear in this setup. Mixing them up causes many of the errors listed later.

| Credential | Lives in | Used for |
| --- | --- | --- |
| Account Manager API client ID and secret | `.env` | Admin work such as jobs, sites and code versions |
| WebDAV username and access key | `dw.json` | Uploading cartridge code and reading logs |
| SLAS client ID and secret | `.env` | Shopper APIs only, so it is optional here |

## Before you start

- **Node.js 22.19.0 or later.** Check with `node --version`.
- **A sandbox** and the Business Manager hostname you sign in to. Do not use a storefront hostname.
- **An Account Manager administrator** who can create an API client for you.
- **Your short code and organization ID.** In Business Manager, open Administration > Site Development > Salesforce Commerce API Settings. Salesforce explains both in [Base URL and Request Formation](https://developer.salesforce.com/docs/commerce/commerce-api/guide/base-url.html).
- **A coding agent**, such as Claude Code.

The tenant ID is the organization ID without its `f_ecom_` prefix. For `f_ecom_abcd_001`, it is `abcd_001`. The hostname uses a hyphen instead, as in `abcd-001`.

:::tip Only need code upload or logs?
You can skip the API client. Those commands need only the hostname, and the CLI asks you to sign in with your Account Manager account. Jobs, sites and code activation need the full setup below.
:::

## Step 1: Install the B2C CLI

```bash
npm install -g @salesforce/b2c-cli
b2c --version
```

If the second command prints a version, the CLI is ready. The [official installation page](https://salesforcecommercecloud.github.io/b2c-developer-tooling/guide/installation.html) also covers pnpm and yarn.

The MCP server does not need the CLI. I still install the CLI first, because it lets you test the credentials before an agent is involved.

## Step 2: Request an Account Manager API client

This is the step that most often needs another person, so send the full request in one message. The client needs three things to line up: a role, a tenant filter and a list of scopes. Account Manager checks all of them before it issues a token.

```mermaid
flowchart TB
    A{Client ID and secret correct?} -->|yes| B{Role added with the abcd_001 filter?}
    B -->|yes| C{Scopes in the allowed list?}
    C -->|yes| OK[Access token]
    A -->|no| E1[invalid_client]
    B -->|no| E2[invalid_scope for the tenant]
    C -->|no| E3[invalid_scope for the scope]
    classDef good fill:#12715B,stroke:#7CF0C0,color:#FFFFFF
    classDef bad fill:#8A2747,stroke:#FF9DB5,color:#FFFFFF
    class OK good
    class E1,E2,E3 bad
```

### Settings to ask for

| Setting | Value |
| --- | --- |
| Display name | Something traceable, such as `Your Name abcd_001 CLI` |
| Organization | The organization that owns the sandbox |
| Password | The client secret. Letters and numbers only, 12 to 128 characters |
| Role | Salesforce Commerce API |
| Tenant filter | Your sandbox, for example `abcd_001` |
| Default scopes | `mail`, `roles`, `tenantFilter`, `openid` |
| Allowed scopes | The `sfcc` scopes from the next section |
| Token endpoint auth method | `client_secret_basic` |
| Access token format | JWT |
| Status | Enabled |

Two details are easy to get wrong:

- **The auth method.** Salesforce's [Admin API guide](https://developer.salesforce.com/docs/commerce/commerce-api/guide/authorization-for-admin-apis.html) selects `client_secret_post`, while the [CLI guide](https://salesforcecommercecloud.github.io/b2c-developer-tooling/guide/authentication.html) recommends `client_secret_basic`, which the CLI uses by default. If your client already uses `client_secret_post`, set `client-auth-method` to `body` in `dw.json`.
- **The role name.** `SALESFORCE_COMMERCE_API` is a role. Do not add it to the scope list.

### Choose the smallest set of scopes

Start with read access. These scopes are enough to list sites, jobs, code versions, catalogs and API schemas:

```text
sfcc.sites
sfcc.jobs
sfcc.scripts
sfcc.catalogs
sfcc.scapi-schemas
```

Add more only when a task needs it. A `.rw` scope includes read access, so it replaces the read-only version.

| When you need to | Scope |
| --- | --- |
| Run jobs | `sfcc.jobs.rw` |
| Activate or delete code versions | `sfcc.scripts.rw` |
| Manage Business Manager users and roles | `sfcc.users.rw`, `sfcc.roles.rw` |
| Check custom API registration | `sfcc.custom-apis` |
| Change eCDN settings | `sfcc.cdn-zones.rw` |
| Deploy an existing Managed Runtime bundle | `sfcc.storefront.deployments.rw` |

The [Authorization Scopes Catalog](https://developer.salesforce.com/docs/commerce/commerce-api/guide/auth-z-scope-catalog.html) lists every scope and the endpoints it opens.

:::warning Keep three clients apart
A client with the Salesforce Commerce API role cannot also be used for OCAPI. Shopper scopes do not belong on this client either. They go on a separate SLAS client.
:::

## Step 3: Create .env and dw.json

Put both files in the project root. First, make sure git ignores them. This matters more than anything else in this step.

```bash
cd "<project-root>"
printf '\n.env\ndw.json\n' >> .gitignore
git check-ignore .env dw.json
```

The last command should print both names. If either file was committed in the past, ignoring it is not enough. Remove it from git and replace the secret.

### The .env file

```bash
# Account Manager API client
SFCC_CLIENT_ID=<client-id>
SFCC_CLIENT_SECRET=<client-secret>

# Optional, for Shopper APIs only
# SFCC_SLAS_CLIENT_ID=<slas-client-id>
# SFCC_SLAS_CLIENT_SECRET=<slas-client-secret>
```

On macOS and Linux, let only your user read both files. Run this after you create `dw.json` too:

```bash
chmod 600 .env dw.json
```

### The dw.json file

```json
{
  "hostname": "abcd-001.dx.commercecloud.salesforce.com",
  "code-version": "development",
  "username": "<your-business-manager-username>",
  "password": "<webdav-access-key>",
  "short-code": "<short-code>",
  "tenant-id": "abcd_001",
  "safety": {
    "level": "READ_ONLY"
  }
}
```

The password is a WebDAV access key. In Business Manager, click your username, choose Manage Access Keys and create one for WebDAV File Access and UX Studio.

The `safety` block starts the setup in read-only mode for supported operations. Step 7 explains how to relax it.

### Which value wins

When the same setting exists in several places, the highest source wins.

```mermaid
flowchart TB
    F[First: Command flags] --> E[Second: Shell environment variables]
    E --> V[Third: Project .env file]
    V --> D[Fourth: Selected dw.json entry]
    D --> P[Fifth: package.json defaults]
    classDef focus fill:#5B3BD6,stroke:#C9BFFF,color:#FFFFFF
    class V,D focus
```

This is a short version of the [official order](https://salesforcecommercecloud.github.io/b2c-developer-tooling/guide/configuration.html). Two rules prevent confusing failures:

- **Do not set `SFCC_SERVER` in `.env`.** If it differs from the hostname in `dw.json`, the CLI ignores the other `dw.json` values to protect you from using the wrong credentials.
- **Keep each pair together.** The client ID and its secret must come from the same source. So must the WebDAV username and password.

## Step 4: Verify from the terminal first

Test the connection yourself before you give it to an agent. If something fails later, you will know that the credentials are not the problem.

```bash
b2c setup inspect
b2c auth token
b2c sites list
```

Each command proves something different.

```mermaid
flowchart TB
    A[b2c setup inspect] -->|values and sources look right| B[b2c auth token]
    A -->|value missing| A1[Fix the file or folder]
    B -->|token returned| C[b2c sites list]
    B -->|invalid_client| B1[Fix the ID, secret or client status]
    C -->|sites listed| D[Ready for your agent]
    C -->|invalid_scope| C1[Fix the role, tenant filter or scopes]
    classDef good fill:#12715B,stroke:#7CF0C0,color:#FFFFFF
    classDef bad fill:#8A2747,stroke:#FF9DB5,color:#FFFFFF
    class D good
    class A1,B1,C1 bad
```

1. **`b2c setup inspect`** shows each value and where it came from. `clientId` should show `DotenvFile` and `hostname` should show `DwJsonSource`. Secrets are masked. It does not contact the sandbox.
2. **`b2c auth token`** proves that the client ID and secret work.
3. **`b2c sites list`** is the real test, because it also needs the role, the tenant filter and a scope.

:::warning Do not ask your agent to run b2c auth token
It prints a live access token, which would then sit in the conversation. Run it in your own terminal.
:::

## Step 5: Connect Claude Code

The plugin is the route Salesforce recommends. Run this in your terminal:

```bash
claude plugin marketplace add SalesforceCommerceCloud/b2c-developer-tooling
claude plugin install b2c-dx-mcp@b2c-developer-tooling
```

To add the server without the plugin, use this command instead. Choose one method, or the tools will appear twice.

```bash
claude mcp add --transport stdio --scope user b2c-dx-mcp -- npx -y @salesforce/b2c-dx-mcp@latest
```

Next, start a new session from the project root:

```bash
cd "<project-root>"
claude
```

Type `/mcp` and check that the B2C server is connected. The [Claude Code MCP documentation](https://code.claude.com/docs/en/mcp) explains the scopes and status messages.

### Ask a safe first question

```text
Check the B2C configuration for this project without revealing secrets.
Tell me which sandbox it points to, which safety level is active,
and what is missing for reading jobs and sites.
```

Confirm that the hostname in the answer is your sandbox. This is what happens behind that prompt:

```mermaid
sequenceDiagram
    participant Y as You
    participant C as Claude Code
    participant M as MCP server
    participant S as Sandbox
    Y->>C: Check my configuration
    C->>M: Call config_inspect
    M->>M: Read .env and dw.json
    M-->>C: Secrets masked
    C-->>Y: Summary and gaps
    Y->>C: List my sites
    C->>M: Call a SCAPI tool
    M->>S: Request with token
    S-->>M: Site data
    M-->>C: Result, no token
    C-->>Y: Answer
```

### Keep Claude out of the secret files

The MCP server reads `.env` for itself, so Claude never needs to open it. Add this to `.claude/settings.json` in the project:

```json
{
  "permissions": {
    "deny": [
      "Read(./.env)",
      "Read(./.env.*)",
      "Read(./dw.json)"
    ]
  }
}
```

If the file already exists, merge the rules into it. They block Claude's file tools, but they are not complete isolation from shell commands. For a firmer boundary, read about [permissions and sandboxing](https://code.claude.com/docs/en/permissions).

### Do you need the skills too?

Salesforce also publishes [agent skills](https://salesforcecommercecloud.github.io/b2c-developer-tooling/guide/agent-skills.html) that teach an assistant controllers, ISML, jobs and CLI workflows. The MCP server already gives access to the main collections, so no separate install is needed. If you want the CLI and development skills without the MCP server, install the `b2c-cli` and `b2c` plugins from the same marketplace.

## Step 6: Connect Cursor, Copilot, Codex or Gemini

Steps 1 to 4 are the same for every agent. Only the way you register the server changes.

```mermaid
flowchart LR
    CC[Claude Code] --> M[B2C MCP server]
    CU[Cursor] --> M
    CO[GitHub Copilot] --> M
    CX[Codex] --> M
    G[Gemini CLI] --> M
    M --> P[Same .env and dw.json]
    P --> S[(Your sandbox)]
    classDef focus fill:#5B3BD6,stroke:#C9BFFF,color:#FFFFFF
    class M focus
```

### Cursor

Add this to `.cursor/mcp.json` in the project, then reload the server. See the [Cursor MCP documentation](https://cursor.com/docs/context/mcp).

```json
{
  "mcpServers": {
    "b2c-dx-mcp": {
      "command": "npx",
      "args": ["-y", "@salesforce/b2c-dx-mcp@latest"]
    }
  }
}
```

### GitHub Copilot in VS Code

Open the Command Palette and run **Chat: Install Plugin from Source**. Enter `SalesforceCommerceCloud/b2c-developer-tooling`, then select `b2c-dx-mcp`. To set it up by hand, add this to `.vscode/mcp.json`. The top-level key is `servers`, not `mcpServers`. See the [VS Code MCP documentation](https://code.visualstudio.com/docs/copilot/customization/mcp-servers).

```json
{
  "servers": {
    "b2c-dx-mcp": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@salesforce/b2c-dx-mcp@latest"]
    }
  }
}
```

### Codex

```bash
codex plugin marketplace add SalesforceCommerceCloud/b2c-developer-tooling
codex plugin add b2c-dx-mcp@b2c-developer-tooling
```

Start a new session afterwards. The [Codex MCP documentation](https://developers.openai.com/codex/mcp/) covers manual setup.

### Gemini CLI

```bash
gemini mcp add --scope user b2c-dx-mcp -- npx -y @salesforce/b2c-dx-mcp@latest
```

See the [Gemini CLI MCP documentation](https://geminicli.com/docs/tools/mcp-server/).

### Any other agent

If your agent supports local MCP servers, add one that uses stdio, with the command `npx` and the arguments `-y @salesforce/b2c-dx-mcp@latest`. The [B2C MCP page](https://salesforcecommercecloud.github.io/b2c-developer-tooling/mcp/) covers Copilot CLI, OpenCode, Windsurf, Windows and more.

## Step 7: Decide what the agent may change

[Safety Mode](https://salesforcecommercecloud.github.io/b2c-developer-tooling/guide/safety.html) is off by default. The `READ_ONLY` level from Step 3 turns it on for the CLI and the MCP server.

```mermaid
flowchart TB
    R[Agent wants to act] --> Q{Matching safety rule?}
    Q -->|allow| GO[Request is sent]
    Q -->|confirm| ASK{Can the tool ask you?}
    Q -->|block| STOP[Request is blocked]
    Q -->|no rule| L{Allowed by the safety level?}
    ASK -->|you approve| GO
    ASK -->|you decline or it cannot ask| STOP
    L -->|yes| GO
    L -->|no| STOP
    classDef good fill:#12715B,stroke:#7CF0C0,color:#FFFFFF
    classDef bad fill:#8A2747,stroke:#FF9DB5,color:#FFFFFF
    class GO good
    class STOP bad
```

| Level | What it does | Good for |
| --- | --- | --- |
| `READ_ONLY` | Blocks changes and allows known searches | First setup, investigations, shared sandboxes |
| `NO_DELETE` | Allows writes but blocks DELETE requests | Active development on your own sandbox |
| `NONE` | Adds no limit | The default. Avoid it with an agent |

While `READ_ONLY` is on, running a job or activating code is blocked, and so is a CLI upload. That is the point. When you need one kind of change, add a rule for it instead of removing the level. This one asks before each product update made through the MCP server:

```json
"safety": {
  "level": "READ_ONLY",
  "rules": [
    { "operationId": "updateProduct", "action": "confirm" }
  ]
}
```

A change also needs a matching write scope from Step 2. Safety Mode never grants access that the client does not have.

:::warning Safety Mode is not a full sandbox
It checks supported B2C requests. It does not cover every local file change, debugger action or other tool the agent can use. Keep production credentials out of this setup, and keep your agent's own approval prompts on.
:::

## Step 8: Put the agent to work

These prompts suit a read-only setup. Each one names the limit as well as the task.

**Investigate a job**

```text
Look at job runs from the last 24 hours on my sandbox.
List the failures, the step that failed and the likely cause.
Do not run or change any job.
```

This needs the jobs scope. Reading the log files also needs WebDAV access.

**Check what is deployed**

```text
Show the active code version and the cartridge path of each site.
Point out any cartridge that is in a path but missing from this repository.
```

**Research before coding**

```text
Search the B2C Commerce documentation for the current way to add
a custom SCAPI endpoint. Link to the pages you used.
Do not write code yet.
```

Documentation search works without any sandbox credentials, so it is a good first test.

### Tell the agent when to use the tools

Add a short section to `CLAUDE.md`. Codex reads `AGENTS.md`, and other agents have their own file. Salesforce has a longer [project setup example](https://salesforcecommercecloud.github.io/b2c-developer-tooling/guide/project-setup.html).

```markdown
## Salesforce B2C Commerce

- Use the B2C MCP tools before shell commands for sandbox questions.
- Work only on sandbox abcd_001. Ask if the target is unclear.
- Ask before you deploy, run a job, import data or change a record.
- Never open or print .env or dw.json. Never print a token.
```

## Run the CLI from the right folder

The CLI reads `.env` and `dw.json` from the folder you are in. It does not search parent folders, so a command that works in the project root can fail one level down. Point to the project when you work elsewhere:

```bash
b2c sites list --project-directory "<project-root>"
```

If you upload cartridges from VS Code with [Prophet](https://marketplace.visualstudio.com/items?itemName=SqrTT.prophet), keep `hostname`, `code-version`, `username` and `password` in `dw.json`. Prophet does its own uploads, so do not count on Safety Mode to stop them.

## Fix the errors you are likely to see

| What you see | Likely cause | Fix |
| --- | --- | --- |
| `401 invalid_client` | Wrong ID or secret, a disabled client, or a different auth method | Check `.env`, the client status and the method from Step 2 |
| `invalid_scope` with `Unknown/invalid tenant scope` | The role is missing or its tenant filter does not include the sandbox | Fix the role and the filter in Account Manager |
| `invalid_scope` that names an `sfcc` scope | The scope is not in Allowed Scopes | Add it to the client |
| Values are empty | You are in the wrong folder | Run `b2c setup inspect` from the project root |
| `DwJsonSource values ignored` | `SFCC_SERVER` differs from the `dw.json` hostname | Remove `SFCC_SERVER` |
| `spawn npx ENOENT` | The agent cannot find Node.js | Start the editor from a terminal, or use the full path to `npx` |
| The agent uses the wrong project | It started in another folder | Start it in the project root and name the project in your prompt |
| A change is blocked | Safety Mode is working | Add a narrow rule if the change is intended |

### The invalid tenant scope error in detail

This error confuses people because the ID and secret are correct:

```text
400 invalid_scope: Unknown/invalid tenant scope: SALESFORCE_COMMERCE_API:abcd_001
```

An administrator can fix it in Account Manager:

1. Open the API client and go to **Roles**.
2. Add **Salesforce Commerce API** if it is missing.
3. Click the filter button next to the role, choose the organization and add the sandbox.
4. Save, then run `b2c sites list` again.

To see what the client holds now, someone with access to API clients can run this. It opens a browser sign-in.

```bash
b2c am clients get <client-id> --expand organizations,roles --json --user-auth
```

## Final checklist

- `.env` and `dw.json` are ignored by git and were never committed.
- The API client secret is only in `.env`, and only your user can read it.
- The client has one role, one sandbox in its filter and only the scopes you need.
- `b2c sites list` works from the project root.
- The agent reports the right hostname and the `READ_ONLY` level.
- The agent is denied direct access to both secret files.
- The secret was shared through a password manager, not chat or email.
- No scratch file with credentials is left in the project.

Start read-only and let the agent earn wider access one task at a time. Reading alone covers a lot of daily work, and it is much easier to add a permission than to undo a bad import.

## Official references

- [Agentic B2C Developer Toolkit](https://developer.salesforce.com/docs/commerce/commerce-api/guide/b2c-developer-tooling.html), Salesforce Developers
- [Authorization for SCAPI Admin APIs](https://developer.salesforce.com/docs/commerce/commerce-api/guide/authorization-for-admin-apis.html), Salesforce Developers
- [Authentication setup](https://salesforcecommercecloud.github.io/b2c-developer-tooling/guide/authentication.html), B2C Developer Tooling
- [Configuration](https://salesforcecommercecloud.github.io/b2c-developer-tooling/guide/configuration.html), B2C Developer Tooling
- [MCP security and access](https://salesforcecommercecloud.github.io/b2c-developer-tooling/mcp/security.html), B2C Developer Tooling
- [Source code and releases](https://github.com/SalesforceCommerceCloud/b2c-developer-tooling), GitHub
