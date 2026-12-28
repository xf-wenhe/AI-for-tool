# 逆潮战翼 · TIDEBREAK ｜JSON Layout V3 外接模块

## 在向日葵桌面客户端开始游戏

1. 打开支持外接模块 V3 的客户端，进入 **设置 → 外接模块 → 选择 layout.json**。
2. 选择本项目的 **outputs/tidebreak/module/layout.json**，不选 main.json，也不是「关于」页的 JSON 预览。
3. 标题界面可以查看「作战手册」，或点「难度」切换新兵、标准、王牌。选「开始出击」进入竖版战场。

**拷给另一台电脑：**可复制整个 module 文件夹，也可复制 Tidebreak.zip 后解压，再选解压目录内的 layout.json。不要只拷 layout.json，也不用浏览器、网页、Python 或联网。

## 操作

- 方向键或 WASD 移动，战机自动开火。J 在散射、光束、追踪间切换。
- 按住 Shift 减速并显示判定点，适合穿过弹缝。空格消耗一枚震荡弹清场。
- Esc 暂停；选择「继续飞行」恢复。F11 切换宿主显示模式。失败后可「重试本关」。
- 海峡、船坞和空中要塞各有一场旗舰战。看到激光预警时，先移出标出的航道。

## 模块内容

入口 layout.json 声明 V3 原生界面树、60 Hz 逻辑、画布和输入；main.json 是由客户端 ModuleVm 加载的受限 JSON 指令，不是 Lua、JavaScript 或网页。六张本地 PNG 分别是 cover、panel、wing、coast、docks、orbit。模块目录共八个运行文件；发行 ZIP 额外包含 module-manifest.json，用于校验每个文件。宿主外框为 1:1，内部有效战场约 9:16。

## 从源码重新制作（开发者）

仓库根目录下，tool/json_layout/tidebreak/build.py 生成 V3 模块内容，编辑或构建后的模块位于 tool/json_layout/examples/modules/tidebreak/。使用仓库现有工具验证、打包和解包；下面的 ZIP 和解包目标必须是新路径，打包工具不会覆盖已有文件。

```text
python -B tool/json_layout/validate_module.py tool/json_layout/examples/modules/tidebreak/layout.json --json
python -B tool/json_layout/pack_module.py --capabilities outputs/tidebreak/client.json pack tool/json_layout/examples/modules/tidebreak/layout.json Tidebreak-new.zip
python -B tool/json_layout/pack_module.py --capabilities outputs/tidebreak/client.json unpack Tidebreak-new.zip Tidebreak-new
```

交付和导入的是原生模块。历史 Tidebreak.html 只是独立的可选演示，不参与生成、导入或执行这个模块。
