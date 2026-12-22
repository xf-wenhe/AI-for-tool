# AI Relay · 回归与审查

- 最新修复：[WorkBuddy 合并候选 ZIP](build/AI-Relay-Review-R4.1-WorkBuddy-joined-candidate.zip)。完整解压，按包内 README 准备依赖，Windows 双击「启动回归与审查.cmd」。
- 正式回退：[原 R4.1 ZIP](Release/AI-Relay-Review-R4.1-original.zip)。单独解压，不覆盖正在使用的版本。Release 内原有目录保留。
- [开发源码](源码/README.md)：23 个运行模块与最新修复包一致。源码入口为 源码/studio.py，tools/standalone 保留发行构建器及其必要自检。
- 候选从 ZIP 解压后的 105 项离线回归通过；未做 Windows 实机启动、WorkBuddy 登录、模型授权或真实审查。未升级正式安装。
- 修复包不含 Python、Git、第三方依赖、账号、配置或报告。不要单独复制启动脚本。本工具独立于同级「会话接力」。
