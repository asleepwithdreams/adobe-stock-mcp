# CLAUDE.md

Read and follow [AGENTS.md](AGENTS.md) for all architecture boundaries, money-safety invariants, mocked-test rules, and PR verification gates.

## Agent Workflow Routing

- **Credit top-up workflow:** Invoke the local skill at [.claude/skills/stock-topup/SKILL.md](.claude/skills/stock-topup/SKILL.md).
- **Live search/licensing without Enterprise API keys:** Use Claude's built-in Adobe connector for search and user-approved licensing, then immediately log each purchase via `npm run record -- --queue <queueId> --asset <id>:<cost>`.
- **Never license any Adobe Stock asset without explicit user approval for that specific run.**
