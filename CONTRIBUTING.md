# Contributing to codex-turbo

Contributions are welcome!

## Local Development

```bash
git clone https://github.com/mrhwrn0504/codex-turbo.git
cd codex-turbo
npm test
```

## Guidelines

- Keep **zero external runtime npm dependencies** (`node:*` built-ins only).
- Keep all MCP tool responses strictly within the `8.8 KB` UTF-8 inline cap.
- Never delete user source code, uncommitted git changes, or personal session histories automatically.
- Add or update `node --test` cases under `tests/` for every behavioral change.
