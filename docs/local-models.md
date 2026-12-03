# Local models (no API key needed)

SÉANCE's default Essence mode is **Earthbound**: only models running on your machine or LAN are used.

## Ollama (recommended)

1. Install from [ollama.com/download](https://ollama.com/download). SÉANCE never installs software for you.
2. Start the Ollama app (or `ollama serve`). It listens on `http://127.0.0.1:11434`.
3. In SÉANCE: Threshold → **Connect intelligence** (or Gateway → Local inference). The wizard shows Ollama's status, your RAM/GPU, installed models and recommendations.
4. Pick an installed model and click **Use this**, or click **Download** on a recommendation. A confirmation shows the approximate size; progress is the real `/api/pull` stream and can be cancelled.

### Choosing a model for a 16 GB RAM / 4 GB VRAM laptop

| Model | Size | Good for |
| --- | --- | --- |
| `qwen2.5:3b` | ~1.9 GB | Default teaching, JSON output for concept maps and quizzes |
| `qwen2.5-coder:3b` | ~1.9 GB | Code explanation |
| `llama3.2:3b` | ~2.0 GB | Explanations, tool calling |
| `qwen2.5:1.5b` | ~1.0 GB | Fast routing (set as routing provider) |
| `qwen2.5:7b`, `llama3.1:8b` | ~4.7–4.9 GB | Better reasoning; partly runs on CPU with 4 GB VRAM, so slower |
| `nomic-embed-text` | ~0.3 GB | Local semantic search: set it as the provider's *Embedding model* |

Windows reports some GPUs' memory capped at 4 GB, so treat the fit labels as approximate.

### Context size

SÉANCE sends `num_ctx` from the provider's **Context window** field (default 8192). Larger windows use more VRAM. Retrieval packs only the most relevant passages into a per-request budget (Settings → Orchestration), so 8K is usually enough for selection explanations; architecture questions benefit from 16K.

## LM Studio, llama.cpp, LocalAI, vLLM

Start the server, then add it in the Gateway (or let the wizard detect it on its default port). Use the base URL including `/v1`. Turn off **toolCalling** if your server or model does not support function calls; SÉANCE then pre-retrieves evidence instead.

A server on another machine works too: enter its LAN address. Addresses outside private ranges count as remote and need Astral mode.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| "Timed out. Is the server running?" | Start Ollama / your server; check the port. |
| "Endpoint not found" | Add or remove `/v1` from the base URL. |
| "model … is not available" | Use **Discover** in the provider editor, or `ollama pull <model>`. |
| Concept map or quiz fails with "did not return valid structured output" | Use a larger model (3B+), or one with JSON mode. |
| Replies are slow | Use a 3B model, lower the context window, keep concurrency at 1. |
