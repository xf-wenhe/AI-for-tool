# 静默潮汐 · Stillwater Signal｜本地发行美术

这组是**原创封面插画和字标，不是游戏截图**。值班员站在雨里的引桥上，北塔的倒影在水下变成一只手。月轮、灯塔、桁架、黄雨衣、灯束和潮痕均为程序化绘制；剧情意象并非实际游戏机制的承诺。图稿只出现游戏名，无宣传语、评论或平台标记。美术由 AI 助手编写的本地矢量绘图程序生成，供发行者审核与披露制作方式。尚未上传、发布或通过商店审核。

## 文件对应

仅 `steam/` 下的十件作品对应商店、美术库或图标槽。**不要把本目录加入游戏包，也不要把这些文件放到游戏截图槽。** `.gdignore` 用于防止引擎导入。

| 文件 | 像素 | 用途 |
| --- | ---: | --- |
| `store_main.png` | 1232 × 706 | 商店主胶囊 |
| `store_header.png` | 920 × 430 | 商店头图 |
| `store_small.png` | 462 × 174 | 搜索和列表，四字中文大标题 |
| `store_vertical.png` | 748 × 896 | 商店竖版 |
| `library_capsule.png` | 600 × 900 | 库竖版，独立布局 |
| `library_header.png` | 920 × 430 | 库头图，刻意与商店头图一致 |
| `library_hero.png` | 3840 × 1240 | 库背景，画面内没有文字；中心 860 × 380 保留关键灯塔光源与人物 |
| `library_logo.png` | 1280 × 462 | 库透明字标，建议预览时选左下侧，与背景分开设置 |
| `shortcut_icon.png` | 256 × 256 | 桌面快捷图标 |
| `app_icon.jpg` | 184 × 184 | 紧凑应用标识 |

**审阅用，非发行资产：** `proofs/contact.jpg` 和 `proofs/sheet.png` 为组合样张，`proofs/library_composite.jpg` 只是左下字标叠加预览，不能替代库背景。另有 120 × 45、184 × 69、300 × 450、32 × 32 等小尺寸参考、库中心安全区域裁切及 `proofs/SHA256.txt`。本地缩放用双三次插值，不保证与平台缩放算法完全一致。

## 本地检查和重绘

从游戏项目目录运行，使用当前 Windows PowerShell 7、.NET 桌面框架和项目现有字体。无需联网或安装软件。检查不打开游戏，也不访问玩家档案。

```powershell
# 核对已有文件：尺寸、解码格式、逐像素透明度、透明标题裁边和 SHA-256
pwsh -NoProfile -File .\marketing\source\press.ps1 -Verify

# 需要重新出图时才运行：会替换 marketing/steam 和 proofs 内相应同名文件
pwsh -NoProfile -File .\marketing\source\press.ps1
```

如没有独立 `pwsh` 命令，请用已运行的 PowerShell 7 在新会话中直接 `& .\marketing\source\press.ps1 -Verify`。更改 C# 文件后重开会话，避免已载入的类型沿用旧版本。同一工程按固定种子绘制；系统绘图栈版本改变时输出字节可能不同，重绘后务必复看样张。脚本还会抽查四个字在两种缩小图上的明暗笔画；这不是视觉可读性的完整替代。

* `source/Layout.cs`：各画幅的独立构图及合成顺序。
* `source/Sky.cs`、`Port.cs` 和 `Tide.cs`：海雾、信号光、港口、灯塔、潮水、人和不对称手影。
* `source/Type.cs`：字形轮廓与印刷肌理。只读取本地 `assets/core/NotoSansCJKsc-Regular.otf` 的目标字形，不使用系统替代字体。字体授权说明见 [Noto CJK](../licenses/Noto-CJK-NOTICE.txt) 和 [SIL OFL 1.1](../licenses/Noto-CJK-OFL.txt)。
* `source/Core.cs`、`Driver.cs` 和 `press.ps1`：软件光栅、输出及校验。采用 .NET 内置 GDI+ 与本机字形提取，无外部贴图、录屏或图像服务。

尺寸及用途依据 Steamworks 的[商店图稿](https://partner.steamgames.com/doc/store/assets/standard)、[库图稿](https://partner.steamgames.com/doc/store/assets/libraryassets)和[社区及客户端图标](https://partner.steamgames.com/doc/store/assets/community)。实际发行前需在平台预览中复查裁切、字标位置与披露项。商店截图另需最终可玩版本中的至少五张真实游戏画面，16:9 且不小于 1920 × 1080。
