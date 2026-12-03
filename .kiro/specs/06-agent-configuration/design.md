# Design: Agent Configuration

## Components

| Module | Role |
|---|---|
| `src/main/intelligence/agents/coven.ts` | `DEFAULT_COVEN` built-ins and `HERMES_AGENT` template |
| `src/main/intelligence/agents/agentService.ts` | Seed, CRUD, duplicate, reset, export/import, `assignDefaultProvider` |
| `src/shared/schemas.ts` | `agentConfigSchema`, `agentExportSchema` |
| `src/main/intelligence/tools/projectTools.ts` | Allowlist and memory-write enforcement at tool call time |
| `src/renderer/pages/Coven.tsx` | Council overview |
| `src/renderer/pages/Forge.tsx` | Summoning Forge editor (identity, runtime, provider/model, tools, memory policy, budget, delegation, test run) |

## The default Coven

| id | Title | Capabilities | Mechanism |
|---|---|---|---|
| medium | Supervisor | supervise, synthesize, delegate | model |
| wraith | Explorer | explore, search | deterministic search |
| architect | Structural intelligence | architecture, explain | model + static architecture summary |
| oracle | Teacher | explain, teach | model |
| archivist | Memory keeper | memory | deterministic Grimoire recall |
| sentinel | Verifier | verify | deterministic citation check |
| alchemist | Problem solver | math, solve | model + `evaluate_math` |
| spectre | Examiner | assess | model |
| hermes (optional) | Autonomous intelligence | research, explore, explain, teach, delegate, supervise, synthesize | Hermes runtime |

Defaults: native runtime, no provider, `budget { maxSteps: 4, maxTokens: 24000, timeoutMs: 180000 }`,
memory read-only, no delegation (Medium and Hermes have `canDelegate: true, maxDepth: 1`).

## AgentConfig fields

Identity (`id`, `name`, `title`, `description`, `avatar`, `accent`), behaviour (`instructions`,
`capabilities`, `temperature`, `maxOutputTokens`), execution (`runtimeId`, `providerId`, `modelId`),
permissions (`allowedTools`, `memoryPolicy {read, write, shareExternal}`), limits
(`budget {maxSteps, maxTokens, maxCostUsd, timeoutMs}`, `delegation {canDelegate, maxDepth, allowedAgents}`),
flags (`enabled`, `builtin`, `deterministic`). Stored as JSON in the `agents` table.

## Key decisions

- **Capability routing** keeps renamed or duplicated agents routable.
- **Deterministic built-ins are locked** so offline operation cannot be broken by an edit.
- **Exports never carry provider ids**, which may reveal paid accounts.
- **Delegation fields are descriptive today**: the engine does not read `delegation.*` or the global
  `maxDelegationDepth`; native delegation depth is fixed at one planning pass (spec 07).
