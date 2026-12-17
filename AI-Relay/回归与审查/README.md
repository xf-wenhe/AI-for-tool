# AI Relay · 回归与审查

- **直接使用最新版**：打开 Release → 20261217-1748 → AI-Relay-Review，双击[启动回归与审查.cmd](Release/20261217-1748/AI-Relay-Review/启动回归与审查.cmd)。
- **发给另一台电脑**：[最新版 ZIP](Release/20261217-1748/AI-Relay-Review.zip)，完整解压再打开。解压后的文件夹可以单独移动，不需要会话接力、上级目录或开发源码。不要单独拿走启动脚本。
- **旧版备查**：[旧 ZIP](Release/AI-Relay-Review.zip) · [说明](Release/AI-Relay-Review/README.md)。

发行包不含 Python、Git、第三方库、账号或密钥。新电脑请按[最新版运行说明](Release/20261217-1748/AI-Relay-Review/README.md)准备依赖。Windows 推荐 Python 3.13 x64；macOS / Linux 可运行 sh ./start.command。需要接入的客户端和模型由使用者配置。

## 开发与验收

- [源码](源码/README.md) 是唯一的开发目录，入口是 studio.py。Windows 可双击同目录的「启动回归与审查.cmd」。不要修改 Release 中的发行文件。
- 在源码目录运行 python -B -E -s -X utf8 build/qa/08-independent/replay_isolated.py 执行模拟数据回归。测试还需要 Tk。build/qa 中旧工程根路径对应现在的「源码」，旧「独立版」对应同级的 Release。[旧界面截图](源码/build/qa/legacy-review-preview.png)仅供对照，不是程序依赖。
- 在源码目录运行 python -B -E -s -X utf8 tools/standalone/build_standalone.py 自检打包。需要生成新版时可追加 --output 新版候选（必须是源码下未存在的目录），不会覆盖已交付版本。
- 两个工具各带一份 relay_mask.py，拆开后也可进行显示脱敏。审查不读会话接力的历史记录，不依赖该目录中的 vendor。

## 已交付包

- 20261217-1748：107,422 字节，SHA-256：BDC9F870752AB5FD82E89A911DB59422C115F2AC4F77FAEB59E5774F511F9B7E
- 旧版：80,853 字节，SHA-256：3B45D796AAC6EF7AA53C478F7BABE5EB55D0A959CDDCF5A3A7C781BD0923EEF8
