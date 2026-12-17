# 静默潮汐 · 原创声音 / Stillwater Signal — sound design

本作的环境声、配乐动机、脚步、机械、无线电与“抄声者”的声音均为本项目自行合成。没有第三方录音、曲库、音色包、采样人声或语音克隆。无线电中的拟声由噪声与失谐正弦波构成。

- 核心动机：三次呼叫后，一声略偏低的迟到回音。它从标题画面进入演练、磁带库与结局。
- 空间：潮闸雨棚、门诊通风管、磁带卷轴、低水涡轮、北塔钢索各有独立声层；与海潮异步循环。走路、疾跑、潜行分别调整湿地、瓷砖和格栅脚步；危险靠近时，天气声让位给呼吸般的低频和心跳。
- 第七回铃井：空间声源位于沉档库的铜铃口，六次铜壳共振之后，第七下被软垫压住。离开井区会淡出。听辨采样时环境声自动收低；长声约 494 Hz、415 毫秒，短声约 740 Hz、125 毫秒，每拍 560 毫秒。
- 结局：封存闸压住最后的回音，广播声在海面交错返回，公开时码则让七次落针完整响起。完成四站采样并在黑匣合轨后，额外续上「第八下」。三段尾曲和附加回铃均为独立立体声原创合成。
- 番外「背潮渡船」：单独编写的螺旋桨与钢船舱共振、两舷水声和值班线来电四层循环，潮水由任务状态驱动；水听器的两下闷响、空白纸带、应急棘轮、换舷预告和两条离船尾声等 11 个独立音效。电话是双载波合成信号，不采集麦克风，不模仿真人声线。所有渡船音源均为本项目原创合成，随本作发行不涉及第三方音频许可或采样署名。
- 退影室：一卷 20 Hz 走片机循环，以及实闸、回声压闸、机械锁存、双闸和终场快门五个独立音效。回声以关卡实际压闸事件为准，不预设延迟，不采集设备声音、视频或人声。快门后保留约一秒静默。
- 夜间音效：降低追逐、警报和机组音效的突发音量，混音峰值上限由 −2 降为 −9.5 dBFS。三拍线索的原始音量、音高和节奏不变。
- 可访问性：危险声源按摄像机方位显示中文字幕；即使游戏音量为零，字幕仍可开启。
- 源码：`tests/audio_synth.py`、`tests/audio_copper.py`、`tests/audio_codas.py`、`tests/audio_ferry.py`、`tests/audio_print.py`（Python + NumPy，仅用于离线合成）及 `scripts/audio.gd`（Godot 实时混音）。发行版无需 Python 或网络。

## Rebuild / QA

From the game root: `python -B tests/audio_synth.py`, `python -B tests/audio_copper.py`, `python -B tests/audio_codas.py`, `python -B tests/audio_ferry.py` and `python -B tests/audio_print.py` recreate deterministic 24 kHz, 16-bit PCM WAVs; passing `--check` to each script measures the decoded files only. Preserve the adjacent `.wav.import` files (no normalization or lossy compression). After importing with Godot 4.5.1, run `godot --headless --audio-driver Dummy --path . --script res://tests/audio_checks.gd` to exercise the actual mixer without using system speakers. Repeat with `res://tests/audio_endings.gd` to verify all three chapter-five choices both with and without the eighth reply, from restored mission data through the actual tower interaction. Use `res://tests/audio_voyage.gd` for the optional ferry, including a held tide, side changes, receiver comparison, both exits, mute, pause, and night mode. Use `res://tests/audio_darkroom.gd` for timed, assisted, mechanical and erased/replaced projections, caption side, and final silence. All mixer tests must run at normal speed (no fixed-fps simulation).
