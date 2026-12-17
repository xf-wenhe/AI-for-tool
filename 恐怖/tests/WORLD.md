# 空间、交互与回读验证

在项目目录用 PowerShell 运行。仅执行源码测试，不覆盖玩家档案。所有 `--headless` 里程均为固定物理帧下的游戏内位移，不表示手动游玩时长、真实 FPS 或可探索面积。

```powershell
$godot = '.\.tools\godot-4.5.1\Godot_v4.5.1-stable_win64_console.exe'
function Test-World([string]$suite, [string[]]$cases = @()) {
    $log = ".tools/qa-world-$suite.log"
    & $godot --headless --fixed-fps 60 --path . --log-file $log --script "res://tests/world_$suite.gd" -- @cases
    if ($LASTEXITCODE -ne 0 -or (Select-String -Path $log -Pattern '^(SCRIPT ERROR|ERROR|WARNING):')) {
        throw "$suite failed: $log"
    }
}
Test-World routes
Test-World detours @('matrix')
Test-World reentry
Test-World gateproof
Test-World instruments
Test-World call_board
Test-World crossing
Test-World crossing_live
Test-World return_light
Test-World ferry
Test-World echo_harness
Test-World echo_walk
```

## 哪些测试能回答什么问题

| 测试 | 覆盖 | 边界 |
| --- | --- | --- |
| `routes` | 五章入口、巡逻点、所有互动点、常规罗盘与两个分支、每段锚点间地面与站立净空、可见开门与实体碰撞、跨存档的救援和机械反馈 | 用玩家的胶囊体、`move_and_slide`、相机射线；分路线各自复位。按剧情验证门锁另见 `reentry` 与 [连续行走](WALK.md) |
| `detours matrix` | 五章及渡船的非存档、非躲藏互动点，各向 8 个方向尝试离开 6.33 m；站、蹲分别测门全开与全闭。沿实际罗盘提示走回，须在触及距离内射线命中原 ID | 测试起位按每个互动点前方坐标初始化。实际移开不足 1.58 m 的尝试计入 `too_near`，不算成功；不是任意坐标全覆盖 |
| `instruments` / `call_board` | 使用真实任务交互切换三面压力表、三行接带票、值班室 CRT 及听筒外放反馈。每个状态同时由 JSON 恢复的任务映射到第二场景，对比指针方向、票位、文字、故障状态和声道 | 验证任务状态驱动的场景，不是播放录音或读取正式用户档案 |
| `gateproof` | 9 扇实体闸门，站、蹲分别从门两侧沿 3 条横向轨迹试走并投射视线，检测关闭实体和开启后通路 | 每个方向独立起位；包含正常流程起初不可进入的反面样本，不改变真实任务和状态 |
| `reentry` | 每章独立情景，走路、蹲行、开灯及 E 使用游戏内部按键。真实写入并重新载入独立 QA 存档；检验开关、灯、门、角色与任务状态，包含锁桥西侧往返 | 启动前检查 `user://qa/session_…` 空档；允许每情景一个指定起点，期间只由真实存档重置位置。转向由测试脚本设置 |
| `crossing` / `crossing_live` | 借声栈道：板位、脚步、错拍与重试、蹲行、掩体、读取回放；后者运行游戏控制器和实际 QA 存档 | 过板本身不应落盘或改压力，合法 E 后才能获得录音 |
| `return_light` | 北塔倒影：真实游戏内步点与灯，1.7 秒延迟、不同帧距、队列上限、弱动态静态备选 | 不读取麦克风或桌面图像，不测试音频输出 |
| `ferry` | 渡船中桥与两舷、手轮捷径、潮区、两侧回头路、船首和舵台射线、图上净空 | 独立物理关卡；整局场景入口、真实按键和退出另见 [渡船验证](FERRY_MISSION.md) |
| `echo_harness` / `echo_walk` | 确认常规五章和渡船不创建退影室，在已有场景上拒绝再次构造；测试东西两侧、动态与静态倒影、机械辅助、双闸出口 | 独立场景；界面和完整一局另见 [退影室验证](ECHO_QA.md) |

仅重测某章可用 `Test-World routes @('2','3')`、`Test-World detours @('matrix','3','5')`、`Test-World reentry
Test-World gateproof
Test-World instruments
Test-World call_board @('3')`。主线编号为 0–4；`detours` 的 5 只是独立渡船的测试编号，不是第六章存档。

## 参考基线与判读

2026-12-14，在 Windows Godot 4.5.1 源码中实测的快速定位值（后续场景调整可改变距离）：

* `routes` 完整路线相机命中依次 10/10、13/13、13/13、14/14、13/13；净空图共 249 段、5,585 个离散样本。长坡每个样本沿竖直方向另查地面，胶囊上抬 0.09 m 避免地面误报。采样间隔不超过 0.43 m，不能代替连续行走。
* `detours matrix` 总计 1,216 次向外尝试，其中 152 次挪动不足，余下 1,064 次全部返回射线范围，累计移动 11,619.9 m（含出发和回程）。只有 `blocked=0` 并且实际执行数没有异常减少，才视为通过。
* `instruments` 35 对状态、1,019 项断言，包括 16 种阀门开关组合和全部 10 种可达总压力，接带正序、反向、错误、复位与旧档前缀修正。`call_board` 24 种四项交互排列，每种附加重拨和补翻维修簿，192 对反馈、6,924 项断言。
* `gateproof` 216 次站/蹲冲门、216 次视线全部通过。门板厚 0.25 m，角色半径 0.30 m，闭门时实测距门中心最小 0.426 m。
* `reentry` 五个独立情景共 27 个目标、19 次 E、10 次 F、10 次存读，累计 1,673.6 m；锁门位于 x=25.87，站/蹲向东最远 x≈25.44；锁门之前罗盘引向西侧安全出口，开门后才可横穿。

这些是特定用例的实测值，不是保证所有随机路线无碰撞。正式可执行包应另跑启动、连续行走、档案隔离和图形检查。图形回归脚本 `world_visual.gd` 只捕获游戏自己的离屏视口；须由独立的临时宿主窗口传入 `--wid` 和 `-- offscreen`，不在上述命令里自动执行。
