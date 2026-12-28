# DevMemory 开发者集成（可选安装）

此目录是可选择使用的适配器，不会自行安装或修改已有的全局配置。
全程使用本地 SQLite；CLI/MCP 不调用网络或模型。MCP 客户端取得的工具结果可能被该客户端带入其模型上下文；首次读取既有历史或跨会话记忆前，应向用户说明这个边界并取得许可，不要上传原始聊天、凭据、私钥等数据。只带入完成任务所需的最小摘要。

## 验证本地服务

在项目根目录运行（Python 3.10+）：

    python -B devmemory_cli.py --help
    python -B devmemory_cli.py --db D:/temp/devmemory-check.sqlite stats
    python -B devmemory_cli.py --db D:/temp/devmemory-check.sqlite rpc

RPC 每行一个 UTF-8 JSON 对象，例如：

    {"method":"search","params":{"query":"设备列表加入","project":"sunlogin","limit":5}}
    {"method":"context","params":{"project":"sunlogin","max_tokens":1200}}
    {"method":"recent","params":{"project":"sunlogin","limit":5}}

每行响应为 {"ok":true,"result":...} 或 {"ok":false,"error":{"type":...,"message":...}}。
可给进程传入独立数据库路径 --db，或设置 DEVMEMORY_DB。不要在真实数据库上执行合成测试。

## MCP 客户端

推荐使用 Python 解释器绝对路径，避免客户端 PATH 不一致。stdio 命令：

    python -B "D:/work/AI/game/AI MEMORY/devmemory_cli.py" mcp

MCP 实现 initialize、notifications/initialized、ping、tools/list、tools/call，支持 2024-11-05、2025-03-26 和 2025-06-18 三个协议版本。双向标准输入输出，每行 JSON-RPC，无需 HTTP 服务。

| 客户端 | 配置方式 |
| --- | --- |
| Codex | 使用 adapters/codex.config.toml.example 示例，合并到用户选择的 MCP 配置位置，不覆盖原文件 |
| Claude Desktop / Claude Code | 使用 adapters/claude.mcp.json.example 的 mcpServers 项；用户确认配置位置后手动合并 |
| WorkBuddy | 如果当前版本提供本地 stdio MCP，使用 adapters/stdio.mcp.json.example 的命令和参数；否则使用 Skill 或 CLI |
| Qoder | 同上，使用当前版本配置界面支持的 stdio 字段；否则使用 Skill 或 CLI |

以上示例仅说明进程参数，不假设四个客户端都已安装或版本支持相同配置格式。安装后在客户端工具列表确认 12 个 memory_ 工具，并在单独的合成数据库中测试，不把生产历史直接交给外部模型。

## 可安装 Skill

将 skill/devmemory 整个目录复制到客户端实际支持的 Skill 目录，可项目级或全局级安装。
只复制此文件夹，不覆盖已有同名 Skill，确认路径冲突后再选择安装位置。Skill 本身无自动读取真实历史的授权。

## AI Relay / Review

见 adapters/relay-review.md，包含候选经验和跨会话恢复规则、最小检索上下文和只读初始查询。
通过 RPC 或 MCP 调用，而非扫描/上传原始会话。
## Direct CLI commands and host hook

    devmemory.cmd search "设备列表" --project .
    devmemory.cmd context --project . --max-tokens 800
    devmemory.cmd history --module hosts
    devmemory.cmd failures --project sunlogin
    devmemory.cmd recall --file lib/hosts.dart

Use devmemory.cmd from its actual installed directory (or absolute path); it prefers
the packaged runtime even without PATH, then DEVMEMORY_PYTHON, then python.
A hook is available for a host that explicitly obtained the user's authorization:

    python -B integrations/devmemory_hook.py task-start --db D:/temp/check.sqlite

Provide a single JSON document on stdin, for example:
{"project":"sunlogin","allow_memory_context":true,"max_tokens":800}
Use review or restore with the same input shape. The output contains only text and
its token estimate, not returned item objects. When no permission was granted,
omit allow_memory_context and the hook will refuse to read.
For task-end provide {"project":"sunlogin","allow_propose":true,"proposal":{"type":"bug","content":"合成案例：设备列表回归测试通过，实际设备待验收。"}}.
The hook only returns a proposed candidate receipt, never verifies or promotes it.

Optional Skill installer (dry run first):
    python -B integrations/install_skill.py "<client skill parent directory>"
    python -B integrations/install_skill.py "<client skill parent directory>" --install
Existing destinations are rejected; this does not alter any client configuration.
### Scoped historical evidence
Pass the project identifier, platform, branch and repository-relative file when
known to memory_search, memory_project_context, memory_find_similar_bug,
memory_get_failed_attempts, memory_get_business_rules, memory_get_preferences and
memory_get_recent_tasks. The hook accepts the same scope fields. Do not use
absolute private paths. memory_get_business_rules is a current A/B verified view;
candidate evidence (C/D, proposed, old versions or failed approaches) must be
reviewed separately via search/get and is never a current approved requirement.
For direct CLI and the hook, project "." is resolved locally using the collector's
anonymous project identifier (name and opaque path hash), not the absolute working
directory. For MCP, provide the known project identifier rather than "." if the
client's stdio process is launched from a different working directory.
### Verified Git change links
Choose the exact local repository root and an existing memory ID; provide a unique
commit hash and exact changed repository-relative paths:

    devmemory.cmd git_preview --id 42 --path "D:/work/project" --commit 0123456789abcdef0123456789abcdef01234567 --files src/a.py src/b.py

After inspecting the result, explicitly confirm persistence with git_link and --confirm. The equivalent RPC methods git_preview and git_link accept path, id, commit, files (empty array for commit-reference-only), confirmed=true for linking, and optional
reference_kind ("explicit" or "mentioned"). An explicit user-selected reference is
distinct from a reference present in the same sanitized technical message.
Only actual changed files in the selected commit are recorded, never guessed by
timestamp, branch snapshot or basename. No checkout/fetch/config change occurs.
The result is Git change evidence, not evidence the bug was solved; tests and
user-confirmed causal verification remain independent.
The fourth review adds verified file/commit reverse lookup across CLI, RPC and MCP. memory_search accepts a query, an exact repository-relative file, or a verified commit hash; at least one is required. Specify a project when the same filename can occur in more than one repository. memory_project_context carries the same project and scope filters. The default remains local-only; no client configuration is enabled globally.
