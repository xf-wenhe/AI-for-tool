# 退影室 · 17 秒回声：独立验收

**入口**：任一主线结局后，标题页选择潮汐档案，按两次右方向键进入第三项「实验 · 退影室」。不属于五章主线，也不是渡船的下一步。

**玩法**：面对中央退影机，按 E 开始。到任一侧按 E 扣闸，回声开始复走。沿隔墙背面的横廊到对侧，回声压住原闸时按 E 合闸，之后从中央门离开。早到或错过，可在对侧按 E 定格到接触帧，再按一次合闸。在原侧重放或回中央重录均可。

- 十七秒留影：第一次扣闸须在 17 秒内。提前扣闸的余时用最后站姿补齐，不用等待。
- 辅助留影：不限录制时长，循环保留最近的 17 秒，回放到末帧会维持。减少晃动时位置预告是静态标记，「尚未压闸」不是已扣闸。
- 机械锁存：不记录轨迹，不计时。两边依次扣闸。暂停菜单里也能清空已有轨迹并改用机械，已扣住的闸不会松开。
- 仅在本次会话临时保存游戏内角色脚底坐标和闸位、时刻，20 Hz，最大 341 个位置；不读取麦克风、摄像头或键盘历史。不写入主线、档案或设置。操作日志和暂停菜单停止计时。

## 在项目根目录运行

```powershell
$g = '.\.tools\godot-4.5.1\Godot_v4.5.1-stable_win64_console.exe'
& $g --headless --path . --script res://tests/echo_relay_test.gd
& $g --headless --path . --fixed-fps 60 --script res://tests/echo_relay_route.gd
& $g --headless --path . --fixed-fps 60 --quit-after 160000 --script res://tests/echo_session_walk.gd
& $g --headless --path . --fixed-fps 60 --quit-after 160000 --script res://tests/echo_session_walk.gd -- --from-campaign
```

1. `ECHO_RELAY_TEST`：纯状态机、变帧率、边界、关闭与恢复、环形缓冲和错误顺序。没有场景或存档。
2. `ECHO_RELAY_MAP_OK`：正式世界与角色，正常走速，东西两个方向都要在第一轮直接合闸。追加 `-- --draft-rig` 才是隔墙草模，草模不能代替正式地图测试。
3. `STILLWATER_ECHO_SESSION_OK full=false`：测试场景先通过任务状态机构造合法通关档案，快速验证真实控制器。此模式不代表走完了五章。
4. `STILLWATER_ECHO_SESSION_OK full=true`：从全新隔离目录用已有五章步行器实际行走、互动和通关，继而通过键盘打开档案，进入退影室。此模式不使用通关种子。需要同时看到五次 `chapter_pass`、主线 `ending`、七次 `echo_end` 和 `echo_return` 的主线继续。不要同时传入 `--walk-campaign`，这会启动另一套诊断。

控制器测试用走路和转向按键通过走廊，在相机射线及脚底位置同时命中后传入 E，不直接设置玩家坐标、按钮行为、任务状态或时钟。三个模式各测首闸在西、首闸在东，另测一次东侧超时恢复。验证暂停及日志冻结、过期重录、取消与确认重开、清空本卷、切换玩法、静态提示、合闸开门和返回原记录。每次启动仅检查本进程独立 QA 目录。对比 `echo_baseline` 与 `echo_return` 中全部文件的 SHA-256，主线、档案、设置应逐一相同。

无窗口验证使用加速模拟，不是实际游戏时长、画面效果或硬件性能测试。上述脚本位于源码测试目录，不直接随发行包导出。退出码为零仅是必要条件，还须核对成功标记并检查错误、超时和资源泄漏。

## 独立的导出包诊断

仅在包含该诊断的包中，从全新的临时 QA 目录跑真实五章与退影室。没有档案种子。主线进入结局、回标题、进档案、退影室七趟、返回原主线均须实际成功。此处请勿同时传入 `--ferry-after-clear` 或 `--replay-roundtrip`。默认剧情引导路线与普通难度等主线参数仍按 WALK.md 设置。

```powershell
.\StillwaterSignal.exe --headless --fixed-fps 60 --quit-after 180000 --log-file "$PWD\echo-qa.log" -- --walk-campaign --echo-after-clear
```

确认日志同时包含 `STILLWATER_ECHO_AFTER_CLEAR_OK branches=7` 和 `STILLWATER_WALK_OK`。比较 `echo_baseline` / `echo_return` 的 `hashes`（全部现有文件逐个 SHA-256）和 `prefs_digest`（内存设置序列化后的 SHA-256）。普通模式首次运行可能没有独立偏好文件，此时也不能因旁路而多出新文件。
