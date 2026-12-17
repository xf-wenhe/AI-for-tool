# 静默潮汐 · 核心与输入验收

项目根目录为以下命令的工作目录。Godot 版本为 4.5.1 standard，Windows x86-64，
使用 OpenGL 兼容渲染。导出的 StillwaterSignal.exe 与同名 .pck 必须相邻。
测试文件夹不会打进包内；打包后的安装自检入口在 scripts/install_check.gd。

## 核心行为

- 主菜单、暂停、日志、设置和结局页面共享同一套布局。只暂停游戏场景，不暂停 UI。
- 键鼠：WASD 移动，鼠标或方向键转向，E / 空格 / 左键调查，按住 Shift 跑步，
  按住 Ctrl 或 C 蹲下，F 手电，J / Tab 日志，Esc 暂停/返回，F11 切换全屏。
- 手柄（按 Xbox 键名称）：左摇杆移动，右摇杆转向，A / X 调查，
  LB 或按住左摇杆奔跑，按住 B 蹲下，Y 手电，View 日志，Menu 暂停。
  菜单可用十字键/左摇杆，A 确认，B 返回，右摇杆上下滚动长文。
- 长记录可以用方向键、PageUp / PageDown、Home / End 或鼠标滚轮阅读。
  主菜单查看设定/岸检站训练不改写主线；新游戏覆盖既有记录前二次确认。
- 接口：world.build(index, spec) 返回 spawn、yaw、patrol、targets 和 probes。
  玩家摄像机沿屏幕中心发出 3.30 m 射线，读取碰撞体或其父节点的 id、label 元数据。
  hide、save 与同名前缀加下划线的站点由引擎处理，其余交给 mission.interact(id)。
  每次交互同步 mission.snapshot() 至 world 和 stalker，并用 mission.status() 刷新 HUD。
- 正常记录在应用用户目录，配置与剧情分开。两代轮换，各含结构版本、序号与完整性校验。
  新剧情开始、进入新章节、剧情检查点和记录器交互会保存；最后确认结局不覆盖回选点。
  当章出口交接后不能在本章再操作，故本章快照不得含自己的完成出口；后续章节仍保留前章出口。
  terminal_checkpoint.gd 在五章分别重建校验正确但锁死的交接记录，回退至仍能操作的上一代。
  安装自检及所有此处列出的测试均使用新建的 user://qa/session_* 记录子目录。
  上报的 STILLWATER_QA_DIR 行只指向本次测试目录，不依赖系统 APPDATA 重定向。

## 源码自动检查

在 PowerShell 中：

~~~powershell
$e = '.\.tools\godot-4.5.1\Godot_v4.5.1-stable_win64_console.exe'
& $e --headless --path . --script res://tests/core.gd
& $e --headless --path . --script res://tests/regression.gd
& $e --headless --path . --script res://tests/accessibility.gd
& $e --headless --path . --script res://tests/layout.gd
& $e --headless --path . --fixed-fps 60 --script res://tests/arrival_control.gd
& $e --headless --path . --fixed-fps 60 --script res://tests/save_recovery.gd
& $e --headless --path . --fixed-fps 60 --script res://tests/archive_resilience.gd
& $e --headless --path . --fixed-fps 60 --script res://tests/terminal_checkpoint.gd
& $e --headless --path . --fixed-fps 60 --script res://tests/watch_runtime.gd
& $e --headless --path . --fixed-fps 60 --script res://tests/echo_session.gd
& $e --headless --path . --fixed-fps 60 --script res://tests/ferry_session.gd
& $e --headless --path . --fixed-fps 60 --script res://tests/replay.gd
& $e --headless --path . --fixed-fps 60 --script res://tests/frame_profile.gd -- --verify-staging
& $e --headless --path . --script res://tests/rapid.gd -- mixed 32
& $e --headless --path . -- --check-install --check-pad --walk-practice
~~~

- core：真实输入分发、菜单、行走、照明、交互、日志、暂停、下蹲、训练隔离；
  不以单独的训练通过代替完整安装验收。
- regression：偏好边界、按钮状态、实际低门碰撞/蹲行、藏身、谜题、损坏记录回退。
  损坏模拟只对进程自己的 QA 记录执行。
- save_recovery：用当前进程新建的 QA 双代文件，保留真实码头初始记录，人工生成
  校验正确但章节、任务、序号非法的另一代，验证读取不写盘、旧格式继续、
  合法推进不覆盖上一份好档，以及未来版本存档/偏好只读。此测试不读取玩家原记录。
- accessibility：键盘与手柄焦点、长文首尾、滚动、断连处理函数、安全暂停。
- layout：800×450、1366×768，各跑 100% 和 125% Godot 内容缩放；
  检查菜单页脚、设置、日志、长文本末行、结局按钮和左右焦点。
  这是程序内布局缩放，不改 Windows 系统 DPI。运行 .\tests\layout_windows.ps1 可另做
  两个实际尺寸的隐藏 GPU 检查，只记录本游戏视口帧，不读取桌面内容；脚本会在
  build/qa-ui-* 的独立数据目录验证图片尺寸、焦点与控件边界。
- rapid：可选 mixed、home、caught、pause、reload，实际执行游戏退出流程。
  使用 --verbose 查看引擎结束时是否仍有待回收的播放资源。
  物理加速时仍要给原生混音线程真实时间；不能把强制结束进程算作正常退出。
- 任务、世界、敌人和音频的独立测试另见同目录脚本。仅从站点探针开始的测试
  检查交互和状态，不等于从出生点连续走到该站。

## 通关后重访与图形基准

- replay：用真实菜单、键盘和合成手柄事件，从第一次主线通关解锁档案。五个章节和
  广播前书签逐一进入，核对内存记录、主动记录、重生、关闭确认、放弃、重载、选择
  不同结局、明确收录、从主线继续。检查两代主线记录及两代档案的 SHA-256，
  最后仅截断本次 QA 进程刚生成的记录以测回退。站点用摄像机射线和直接摆位，
  不是连续跑图的替代。在 800×450、125% 游戏内容缩放下也验证全部书签与三按钮页。
- 夜间音效默认关，抄声者复诵默认开。旧版没有这两个字段时仍采用上述默认值。
  复诵只控制生物模仿，不移除剧情谜题、必要字幕或警报音。
- frame_profile.gd 的 --verify-staging 仅检查角色脚底、朝向、光源与相机位置，禁止将
  无头时钟当作显卡帧率。Windows 可在空闲时单独运行 .\tests\frame_windows.ps1，
  读取本游戏五章真实 OpenGL 场景、手电与仪表。脚本只创建隐藏宿主，使用独立
  数据目录、Dummy 音频驱动、1280×720、游戏进程内关闭 VSYNC，不捕获桌面。
  两档画质交错测试，沿用项目 120 帧上限。每组预热 28 帧，取后续 108 个实际
  frame_post_draw 单调时钟间隔，输出 P50 / P95 帧间隔、绘制次数与图元，原始
  数据在 build/qa-perf-*/1280x720/StillwaterSignal/qa/session_*/profile.json。
  帧间隔包含模拟、渲染提交和驱动反压，不是显卡硬件时间戳，不含首帧及加载。
  PROFILE_LOAD 的 setup 阶段包含建景、载入卡和入场等待，本项不是纯 CPU 建模时间。
  另列入场后第一帧提交、预热段最大帧间隔与稳态中超过
  16.67 ms 的帧数。保留所有预热帧原始值；不清除用户图形驱动缓存，不假定首次安装。
  这是源码版窗口的固定视角基准，不是随机关卡最低帧率，也不是玩家屏幕刷新率。

## 入场、追逐难度及退影室

- arrival_control.gd 用合成提交检查入场状态机：图形窗口先呈现接通信号，再在遮罩后
  构建场景。首次场景绘制期间暂停游戏时钟、灯光开关、移动和追逐；Esc、切走、
  最小化或未呈现时应进入安全暂停而不是强占鼠标。无头运行不等待不存在的显示表面。
- 真实图形计时由 .\tests\cold_windows.ps1 -Scenes dock -CompareCache 提供：
  每案新建独立进程和配置目录。仅将首次 QA 自行生成且 SHA-256 复核的着色器缓存
  交给同一案的第二次运行，不清除玩家、显卡或系统缓存。-TicketShot 保存自带窗口的
  载入卡并测试二次进场时按 Esc 的行为，读回像素会额外占用时间，勿与纯计时混用。
  -SweepAB 是仅限试验的遮罩下视锥转向对照，不改正式相机、玩家或步行位置。
- build/qa-cold-*/metrics.json 的 feedback_ms 是确认后到首张载入画面提交，
  first_hidden_ms 是遮罩下实际 3D 首帧，to_first_ms 是首张可操作画面提交，
  input_to_motion_ms 是随后按下移动键到实际位移与转向；p50_ms / p95_ms / largest_ms
  属于开放操作后两秒以上的帧间隔。单独冷启动使用真实 GUI 导航和内存构造的档案；
  数据来自 Godot frame_post_draw，不是显示器扫描完毕，也不是通关证据。
- watch_runtime.gd 检查开启「深夜值守」后仅下次载入生效、当局关闭立即停用，
  剧情模式始终优先、日志提示与夜间混音互不影响。默认和旧偏好都保留原追逐方式。
- echo_session.gd 先走五章站点射线解锁，再逐个选择十七秒留影、辅助留影、机械锁存，
  验证静态预告、暂停/日志计时、放弃、确认擦除、更换玩法、恢复主线和应用关闭。
  退影只在本局内存里存 20 Hz、至多 341 个游戏内足点和扣闸时刻；不录音录像，
  机械锁存不建轨迹。核对所有配置和进度文件名与 SHA-256。连续物理走位另行验证。

## 原生包检查

推荐用项目自带的 .\tools\verify_package.ps1 -Package .\build\releases\<构建目录名> -WalkPractice -CheckPad，
核对 EXE、PCK 哈希，复制到全新目录，从无关工作目录启动，确认测试记录落进独立配置目录。
也可按下面的方式直接对已有安装进行诊断。

指定独立日志路径，再运行导出的程序；不要把当前开发目录设为可执行文件的工作目录。

~~~powershell
# 先打开包含导出 EXE 与 PCK 的目录
$exe = (Resolve-Path '.\StillwaterSignal.exe').Path
$log = Join-Path (Get-Location) 'install-check.log'
$argv = @('--headless', '--log-file', ('"' + $log + '"'), '--',
          '--check-install', '--check-pad', '--walk-practice')
$p = Start-Process -FilePath $exe -ArgumentList $argv -WindowStyle Hidden -Wait -PassThru
$p.ExitCode
Get-Content -LiteralPath $log
~~~

可另用 .\tools\verify_package.ps1 -Package .\build\releases\<构建目录名> -RenderCheck
对新版本进行原生 OpenGL 图形诊断。此时只测试基本安装，不和其他路线共用进程：
隐藏宿主、1280×720、虚拟音频、不改变系统显示设置或移动鼠标。RENDER_VERIFIED
行指向本次应用独立目录；包含标题、设置、演练、日志、第一章和三张进场卡片。
演练是首次入场，主线及重载在同进程内，部分着色器已缓存，且截图读回有成本。
三个 ready_ms 不是三次全新冷启动，亦不等于实际显示器扫描或玩家手动操作。

基础命令 --check-install 要求退出码 0、无 ERROR / SCRIPT ERROR / WARNING、出现
STILLWATER_PRACTICE_OK 和 STILLWATER_INSTALL_OK。它验证正常标题、设置、演练基本输入、
五章资源、音频资源有效性、主线第一章角色落地、写入与重新加载检查点。

- 加 --walk-practice：还要求 STILLWATER_WALK_OK。沿训练室使用输入事件连续移动，
  通过手写转向控制、敲三次钟、按住蹲行穿过低门并实际开门，不写玩家位置。
- 加 --check-pad：还要求 STILLWATER_PAD_OK。测试源是 Godot 合成摇杆/按钮输入，
  经过真实输入映射、焦点系统和物理步；不是已插拔实体手柄的证明。
- 加 --check-watch（验收脚本 -CheckWatch）：在安装自检的初始标题阶段，
  使用独立练习设置，暂置两个章节开场坐标，然后经真按键分发试走两种追查应对。
  确认当场关闭、重新开启须重载、剧情覆盖与设置恢复，以六个 watch/* 阶段和
  STILLWATER_WATCH_OK 为准。仍要求通过常规安装，不与整段剧情路线同时运行。
- 加 --check-save-recovery（验收脚本 -CheckSaveRecovery）：限无窗口 --check-install。
  各建一个同进程、未使用的独立临时目录，写入模拟旧版缺姿态记录及 SHA-256 正确的
  错章或新版记录；不读取真实玩家目录。通过两次 Enter 菜单事件确认「继续值班」实际
  回到已通电的码头，不是重新开始。正常保存只替换异常一代，新版只读，取消新游戏不改档。
  工具核对三阶段恢复标记、模拟输入的外层与内层哈希、进程结束后的两代实际文件及
  STILLWATER_RECOVERY_OK；最后仍须通过普通安装。源码 tests/save_recovery.gd 共用同一
  模块并测试额外的异常字段；tests/archive_resilience.gd 另测主线损坏和档案重访相互隔离。
- 独立 --walk-campaign：走主线，不与 --check-install 混用。路线详见
  scripts/walk_campaign.gd；--witness 是该路线的独立选项。
- -Campaign guide -DeepWatch 对应 --headless --fixed-fps 60 -- --walk-campaign --deep-watch。
  不能加其他难度、结局、安装自检或番外参数。从初始设置用键盘开启深夜值守，连续实走
  五章并读日志，转向、关灯、藏身后抵达封台结局。核对独立偏好文件 SHA-256 与章节、
  日志、交互和记录点数；以 STILLWATER_DEEP_WATCH_OK 及 difficulty=deep 的通关标志为准。
  追查事件次数只统计真实发生的次数，不强行改动敌人；指定情境测试另用 -CheckWatch。
- 默认仅移除本轮刚复制的两份临时程序文件（EXE、PCK）。只有在完整检查
  成功、再次确认生成的临时绝对路径及两份文件 SHA-256 后才移除；保留原发行包、
  同目录下的 verified-manifest.json、native-check.log 和全部临时测试档案。
  如需手动复测，在验收工具参数中加入 -KeepInstall；不会扫描或清理任何旧目录。
- -Campaign guide -FerryAfterClear 通过主线后，继续验证中桥、西舷、东舷三条航线。
  验收比较登船前、返回后与进程退出后的临时记录文件名和 SHA-256。此选项和
  -ReplayRoundtrip 互斥。源代码另可运行 tests/ferry_session.gd（800×450 键盘流程，
  F11、音效、接受关闭与退出后检查）及 tests/ferry_walk.gd（真实走位）。
- -Campaign guide -EchoAfterClear 单独验证通关后的七次退影：计时、辅助、机械三种
  玩法分别从东西两侧出发，另测超时后定格完成。检查从实际主线结局进入、
  七次到达出口、收尾返回原主线、没有新增或改写玩家档案。不能与其他通关后测试叠加。
- 主线已真实通关后可接续 --replay-roundtrip；调用包检查脚本时用
  -Campaign guide -ReplayRoundtrip（或 witness、air，可带 -NormalWatch）。
  只有 --walk-campaign 且进入本进程独立 QA 目录才会执行。该段不注入存档、不跳转角色、
  不直接抓焦点，仅发送游戏内键盘事件：先在码头重访并主动记录、取消一次放弃、再次确认，
  再重访广播前书签，改选结局，走上天台，按确认收录后继续原主线。
  STILLWATER_ROUNDTRIP_PHASE 共八行，分别列出主线及独立档案双份 SHA-256；
  验收脚本对照进程退出后的实际文件，检查主线两代不变，档案仅在主动收录后新增一代。
  除原 WALK_OK 还要有 STILLWATER_ROUNDTRIP_OK main=<旧频道> collected=<新频道>。
- STILLWATER_PHASE 后跟 JSON，记录阶段、物理帧、单调时钟、章节、模式及有角色时的
  坐标、当前准星命中和目标。固定物理帧加速模拟的耗时不是实际显卡帧率。
- 无窗口自检无法验证实际窗口的鼠标捕获、物理手柄、音箱、亮度和显卡性能。
  正式验收还要在窗口中检查这些项，不以安装测试替代。
