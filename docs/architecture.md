# Architecture

```mermaid
flowchart LR
  subgraph Renderer[Renderer: sandboxed React]
    UI[Pages + stores] -->|window.seance.invoke| Preload
  end
  Preload[Preload: invoke + fixed events] -->|single IPC channel, Zod-validated| IPC
  subgraph Main[Main process]
    IPC[ipc/handlers.ts] --> Engine[Orchestration engine]
    Engine --> Router[Router + planner]
    Engine --> Runtimes
    Runtimes --> Native[Native runtime] --> Providers[Provider service]
    Runtimes --> Hermes[Hermes adapter]
    Runtimes --> External[External adapter]
    Native --> Tools[Project tools]
    MCP[MCP tool server] --> Tools
    Tools --> Search[Search service] --> DB[(SQLite + FTS5)]
    Tools --> Grimoire --> DB
    Indexer --> Parsers[Parser registry: tree-sitter, PDF, Office…] 
    Indexer --> DB
    Watcher --> Indexer
    Providers --> Ledger[Usage ledger + budgets] --> DB
    Providers --> Vault[Vault: DPAPI] --> DB
  end
  Providers -->|HTTP| Models[(Local / cloud models)]
  Hermes -->|/v1/runs SSE| HermesAPI[(Hermes API server)]
  HermesAPI -->|MCP over HTTP| MCP
```

## Three independent layers

1. **Model providers** (`src/main/intelligence/providers`): one `ProviderAdapter` per wire protocol (OpenAI-compatible, Anthropic, Gemini, Ollama native). `ProviderService` adds essence policy, budgets, concurrency, rate limits, retries before the first token, fallback, redaction, usage and disclosure records.
2. **Agent runtimes** (`runtimes`): the `AgentRuntime` contract (connect, health, capabilities, sessions, execute with streamed events, cancel, dispose). Native, Hermes and External implementations.
3. **Orchestration** (`orchestration`): builds a validated DAG plan (deterministic router, model planner, coven/direct/ritual converters), runs it with bounded concurrency, budgets and cancellation, streams `ExecutionEvent`s, persists every event, verifies citations, and writes the conversation.

Changing a model edits an agent's provider/model; changing a runtime swaps the adapter. Neither touches the UI or engine.

## Execution of a guided question

1. `exec.ask` → engine creates conversation + execution rows.
2. Router classifies intent (`selection`, `architecture`, `math`, `recall`, …) and builds a plan from usable agents; ambiguous requests go to a small model planner whose JSON is schema-checked.
3. Deterministic steps (Wraith) retrieve budgeted, cited passages. Model steps receive them plus upstream outputs. Selection explanations are cached by file hash.
4. The Sentinel parses `[[path:a-b]]` tags and checks them against the current index and files.
5. Answer + verified citations are stored; the renderer reduces the same events into the Constellation and Timeline.

## Data

One SQLite file: workspaces, files, chunks (+FTS5), symbols, imports, embeddings, conversations, messages, executions + events, memories (+FTS5, source hashes), concepts, assessments, flashcards, usage, disclosures, providers, runtimes, agents, workflows, encrypted credentials. Source changes update chunks/symbols and mark dependent memories and cached explanations stale.
