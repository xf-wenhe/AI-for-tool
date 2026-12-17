# 空站群：独立巡站会话

这是一份工程验收说明，含谜底。四更属于同一个临时档案场景，不是第六章。入场只要求主线已有任一有效结局；不要求先上渡船、进盲井或完成空工牌。

## 边界和所有权

- `scripts/game.gd` 保持原始主线入口。只在点击“空站群”后加载 `ghost_station_flow.gd`；打开卡片、选择班次时分别核对实际档案。卡片屏蔽 F11 写偏好，Esc / B 取消；已失效的开始或确认动作不能覆盖剧情。加载条由 `arrival.gd` 标为“空站群”，沿用实景预热和失焦即暂停。
- 档案项按键次序：重访章节 → 背潮渡船 → 退影室 → 盲井回路 → 空站群 → 返回主菜单。只有最后一项向右移。现有 `ui.gd` 支持第六个按钮与“仅本次巡站”设置标题；不另造输入层。
- `scripts/ghost_station_flow.gd` 只管一次巡站。游戏先 attach，再 begin、build_world、sync。每次进入新建 World 和 Flow，临时设置与原偏好深拷贝分离。正常结束、重选、放弃、关闭和建图失败均随会话释放并还原设置。没有主线追逐者或隐藏进度；`snapshot()` 返回空字典。卡片与结局不是可存档任务，离开不回写读数。
- `assets/world/ghost_station*.gd` 独立提供四向岛架、标志碰撞、读数和路径。场景内部的气候编号只选择视觉环境，不是主线章节。实体数固定 10：四个 Area3D 铜尺、四个报位鼓、两个灯座。`ghost_hub` 只有导航坐标，不是物件。
- `scripts/ghost_station_sound.gd` 可选；共享本游戏总线。入场后才 attach，暂停/继续/终局传 scene_mode，设置传 apply_options，释放时 dispose。四棚音色不编码谜底。终局声仅在确认后发出；缺总线、静音或没装音源都不影响读数和结束。耳朵、颜色和亮度不是解谜门槛。

## 可失败动作

1. 卡片可选 `ghost_start`、`ghost_shift_2`、`ghost_shift_3`、`ghost_shift_4`。实景缺影依次位于东、西、南、北；游戏内不直接提示答案。判定只比较四站真实上下排读数，不读班次索引。
2. 调查先经当次视线目标和 `room.near`，再以固定光学头发射 18 条标志射线和 4 条空隙射线，跳过玩家 RID。读到空值、遮挡或异常组合时不采纳新值，可原地复测。日志可回看每站两个分列读数；错误报位不清空已读记录。
3. 收齐四站后导航只指中塔空平台，抵达后撤销。对着对应铜鼓报位才可操作灯台。两灯先预览，默认“先不决定”；取消后可走到另一灯。错误、重复或过期确认不能完成。最后的 `ghost_keep` / `ghost_shade` 是本次留灯 / 遮灯，不是空工牌 `keep` / `retire`，也不是主线 `seal` / `air` / `proof`。
4. 玩耍中 Esc / Menu 暂停，J / Tab / View 查日志，调查跟随重绑主键、固定空格、左键和手柄。暂停可重选、设置或返回。窗口关闭、重选和放弃默认取消，已完成后 Esc 直接返回档案。焦点与过期手柄信号使用已验证的通用菜单策略。

## 独立复现

以下命令由工程根目录执行，使用项目已校验的 Godot 4.5.1，不需要实体键盘或捕获系统桌面：

```powershell
$e = '.\.tools\godot-4.5.1\Godot_v4.5.1-stable_win64_console.exe'
& $e --headless --audio-driver Dummy --path . --script res://tests/ghost_station_flow_host.gd
& $e --headless --audio-driver Dummy --path . --fixed-fps 60 --quit-after 96000 --script res://tests/ghost_station_flow_walk.gd
& $e --headless --audio-driver Dummy --path . --fixed-fps 60 --quit-after 26000 --script res://tests/replay.gd
```

- `ghost_station_flow_host.gd` 现为规则与实景探针，不再替代游戏入口。检查四种物理布局、16 次采样、96 种顺序、异常及重复释放；通过 1228 项，无角色实走。
- `ghost_station_flow_walk.gd` 加载真实 game.gd。以 QA 目录中的剧情模型提供已解锁档案，在 800×450、125% 测试键盘焦点和 6 个按钮；用设置界面交换 E / F，再靠玩家碰撞连续走两条路线，混用 F 和左键。包含临时设置、关闭取消、错误选择、返回主线，比较检查点、偏好和书签文件 SHA-256 以及内存快照。本轮双路线累计 1105.36 米，853 步，16 次调查，32 组一致性校验。必须看到 `GHOST_FLOW_SESSION pass=true`；单有零退出码不够。
- 上述脚本不能证明正常玩家已从零通关，也不包含真实硬件按键或最终包验证。完整验收另走真实五章后进档案，复核原始档案文件哈希，不把带预置档案的测试当作无种子路线。
- 前一基线 `20261214-230001-d112b` 的完整 12 路见 `build/qa-reports/native-matrix-20261214-230001-d112b-46bd5f.json`。保持原路名、标志、主线三结局及空工牌印记定义，新的独立检查只能追加。原 EXE 为 B7DB2AD1F5835633CB5551854FA6B0F25CC245C0BE63D4A98F10667170B70E55，原 PCK 为 D742D91A3CDB2BB3EF5C8B98063D7BDA5C22A44681A843ABA1FA276B2B5EFBC1；新内容须另打新包并独立校验，不覆盖旧版。
