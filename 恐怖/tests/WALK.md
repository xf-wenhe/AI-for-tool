# 连续行走验证｜静默潮汐

这条 QA 入口只在启动参数包含 `--walk-campaign` 时运行。必须为独立的新存档，避免读取或覆盖玩家正式记录。测试切换设置、选择新游戏、行走、转头瞄准、开关灯、调查和确认结局，均走游戏真实菜单及 Godot 的按键事件队列。普通难度还会用到蹲行、奔跑、横移和维护柜。

## 运行

从项目目录打开 PowerShell。源码用项目自带的引擎：

```powershell
$godot = '.\.tools\godot-4.5.1\Godot_v4.5.1-stable_win64_console.exe'
& $godot --headless --path . --fixed-fps 60 --quit-after 140000 -- --walk-campaign
& $godot --headless --path . --fixed-fps 60 --quit-after 140000 -- --walk-campaign --air
& $godot --headless --path . --fixed-fps 60 --quit-after 140000 -- --walk-campaign --witness
& $godot --headless --path . --fixed-fps 60 --quit-after 140000 -- --walk-campaign --normal-watch
```

正式 Windows 包需要包含这版诊断入口。若验收导出包，从 EXE 所在文件夹运行，保留同版 PCK。下例把引擎日志写在该文件夹，请使用可写目录。若程序是无控制台版本，等进程退出后再打开日志：

```powershell
$trace = Join-Path (Get-Location) ('walk-' + [guid]::NewGuid().ToString('N') + '.log')
$arguments = @('--headless','--fixed-fps','60','--quit-after','140000','--log-file',('"' + $trace + '"'),'--','--walk-campaign','--witness')
$run = Start-Process -FilePath '.\StillwaterSignal.exe' -ArgumentList $arguments -WindowStyle Hidden -Wait -PassThru
$run.ExitCode
Get-Content -Encoding UTF8 -LiteralPath $trace | Select-String 'STILLWATER_WALK_|"stage":"ending"|ERROR|WARNING'
```

## 四种独立的整局验证

| 用户参数 | 难度和访问路线 | 预期 |
|---|---|---|
| `--walk-campaign` | 从设置界面开剧情模式；主线罗盘，避开支线和捷径 | 封存，「没有回音的海」 |
| `--walk-campaign --air` | 主线罗盘；广播台切换一次频道 | 广播，「所有船只请回答」 |
| `--walk-campaign --witness` | 剧情模式；救援、井底失名录音、逆接磁带、维护桥、冷却、四轮监听及合轨 | 公开时码，「第七个名字」，附「第八下」 |
| `--walk-campaign --normal-watch` | 保留普通难度，读工棚簿、开湿档捷径，沿途潜行，北塔利用维护柜等追兵离开后再过上层 | 封存，「没有回音的海」，未被捕获 |

各指令独立启动，不要把最后三个选项同时塞入一局。默认和广播路线跟随主目标的方位引导；支线测试将相同的导航函数用于指定可交互设备。导航只读当前世界状态、目标及方向，不会替玩家开门、预先写入完成标记、关闭追逐者、移动玩家位置、设置镜头朝向或直接调用调查逻辑。章节之间的重建和出生由实际游戏处理；若意外进入被捕界面，整局判失败，不能偷偷读档续跑。

## 如何读日志

- `STILLWATER_QA_DIR` 指向该次独立存档。每条 `STILLWATER_PHASE` 是可解析的 JSON，含章节、场景位置、模拟帧、计时、目标和射线命中物件。
- `aim` 要求角色步行到交互距离、停稳且实际摄像机射线命中目标。随后发送 E。每个非终局的主要调查动作都核对落盘结果。进入和退出维护柜不算任务调查次数，也不能写入新剧情选择。
- `chapter_pass.completed_chapter` 是刚走完的章节，`chapter` 可能是下一章，因为过门触发了真正的换场。序号从 0 开始。
- `ending` 包含最终结局、分支、累计米数、每物理帧最大位移、步声、追逐声、存盘次数和时间。`play_seconds` 是模拟游戏时长；`wall_ms` 是该进程实际花费的墙钟时间，两者不能混用。`--fixed-fps 60` 使无窗口测试加速运行，不能据此宣传游戏有多少小时内容。
- 必须同时看到五条 `chapter_pass`、预期的 `ending` 及 `STILLWATER_WALK_OK`，且进程退出码为 0，无脚本、加载和资源泄漏错误。仅 0 退出码不够，因为达到帧上限时引擎也可能正常退出。
- 这是路径、真实交互及状态机测试，不是画质、帧率、鼠标捕获、环境混音或设备兼容性验收。正式导出包要用该具体发行文件复跑，不以源码测试代替。
