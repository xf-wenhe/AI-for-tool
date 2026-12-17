# Windows 发行前检查（本地，不上传）

1. 使用已核验的 Godot 4.5.1 便携版和 Windows x64 模板。构建命令：`powershell -File tools/build_windows.ps1 -Smoke`。脚本创建独立的 `build/releases/stillwater-…`，不覆写之前的发行目录。
2. 整个发行目录一起复制。确认 `StillwaterSignal.exe` 和 `StillwaterSignal.pck` 同一层，保留许可证与版本清单。测试路径带空格、无 Godot 编辑器、离线、从 Steam 预期的工作目录启动都能进入主菜单。检查设置、关卡进度、存档、字体、分辨率和音量。
3. 走通最终打包版，不用编辑器内截图或测试结果代替。测快速重试、退出重进、至少两个结局、可选任务和救援、所有关卡的入口与出口、设置后的再启动。测试用户档只写隔离目录；用发布说明明确未测试的平台和配置。
4. 真的准备发行时，由拥有权限的人在 Steamworks 建立应用和 Windows depot，在 Launch Options 选 `StillwaterSignal.exe`，对正确的 QA 分支设置 Windows 构建。不要传播测试存档、编辑器、构建缓存、签名密钥、账号或令牌。应用 ID、depot ID 和账号均不在项目中硬编码。
5. 准备描述、内容调查、需要的商店图片和无误的实际游戏截图及至少一支主要是实玩内容的预告片；只展示试玩包已经有的功能和语言。分别提交商店页面和游戏构建审核。能生成并运行本地 EXE 不等于通过 Valve 审核，本阶段不会登录、提交、付费或上架。

6. 可复跑本地隔离验收：使用 tools/verify_package.ps1 -Package 指向某次发行目录；启动从另一个工作目录执行，核对运行前后二进制散列与独立 QA 档路径。-WalkPractice 做真实按键演练；-Campaign guide / witness / air 做五章真实按键连续路线；-NormalWatch 指定普通难度。保留正式验证日志，不把测试目录放进发行包。
7. tools/new_steampipe_preview.ps1 接收用户自己的 AppId、WindowsDepotId 与 Package，生成 Preview=1 的本地 VDF。映射仅含经过 SHA 核验的 EXE/PCK、清单、用户说明和许可证；脚本不会启动 SteamCMD、上传或设置分支。


## 复跑验收

- 使用 `tools/run_release_qa.ps1 -Package <发行目录> -CheckMenuFocus -CheckFieldCase -CheckGhostStation -CheckLightroom` 复测三条主线结局、不同追逐设置、五个番外、空工牌分支、存档恢复和菜单输入。报告在 `build/qa-reports`。手柄为合成输入，不是实插认证。
- `tools/pack_distribution.ps1 -Package <发行目录>` 只打包含 EXE、PCK、清单、说明和许可证的 Windows ZIP，并在压缩后逐项重算散列。调试日志、进度、素材工程和编辑器都不装进分发包。
- 用 `tools/verify_distribution.ps1 -Archive <ZIP 路径> -Sha256 <打包输出的 SHA-256>` 从实际发布 ZIP 解压到含中文和空格的临时目录，从另一工作目录启动 EXE，以隔离档完成演练。此项不验证实际音响或整程帧率。
- 如果第一次进入新环境较慢，须观察载入反馈、恢复首帧和可操作时刻。例如 OpenGL 兼容渲染的首次绘制会编译此前未见的绘制组合，所以要分别测同机冷／暖启动，而不是把第一次的等待当成持续帧率。[Godot 兼容渲染与编译卡顿说明](https://docs.godotengine.org/en/4.5/tutorials/rendering/jitter_stutter.html)

- 低配验收记录：北塔上行冷缓存对照中，移动中的抄声者脱离局部灯光时首次编译新的光照组合，出现一到两帧短卡顿；同一台电脑复走同段没有再出现同量级峰值。测试过的启动预热会使首次可操作更慢，因此没有合入。不能由这个局部测试推断任意显卡、关卡位置或配置的帧率。

- 如需交接源工程，先运行 `python tools/pack_source.py`，再用 `tools/verify_source.ps1 -Archive <源包> -Sha256 <源包校验值> -Campaign` 从空缓存离线重建和走一条主线。还原只使用本机经核验的 Godot 4.5.1 便携工具与 Windows 模板，不带个人存档。

官方参考：[Godot Windows 导出](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_windows.html) · [SteamPipe 上传](https://partner.steamgames.com/doc/sdk/uploading) · [Steamworks 审核](https://partner.steamgames.com/doc/store/review_process)
