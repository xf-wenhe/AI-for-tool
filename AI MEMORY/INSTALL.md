# Windows x64 安装与更新
1. 解压 DevMemory-Windows-x64.zip 的全部内容，打开 Start DevMemory.cmd。无须管理权限或预先安装 Python/Flutter。
2. 可选按用户安装：审阅并通过 Windows 正常脚本策略运行 Install-CurrentUser.ps1。安装器先对照 release-manifest.json 验证文件哈希，再复制到 %LOCALAPPDATA%\Programs\DevMemory\<版本指纹>。相同版本拒绝覆盖；不同版本共存。未签名，不绕过系统安全策略。
3. dist/rollback/ 保留上一版程序包用于回退对照。不要让有已知隐私和隔离缺陷的旧版连接新版库；若只做旧版本对照，将 DEVMEMORY_DB 指向单独的新建测试库。卸载只删除对应程序目录。%LOCALAPPDATA%\DevMemory 包含用户数据库，默认保留。
4. 仅启用你需要的客户端接入，见 integrations/。可选 Skill 安装器默认预览，拒绝覆盖已有同名目录。


本轮升级只迁移 DevMemory 自有索引并可重投影来源，原始会话不修改，程序包不含任何实际会话或索引。普通 token 用量讨论不再触发隔离；真正有凭证的材料仅保留脱敏草稿，在设置中人工复核。之前已经物理删除、只留数量的内容不能由升级找回。不要用旧版本打开升级后的库。

第四轮验收只在真实索引的一致性副本中执行，正式索引未用于写测试。你正常打开新版后，程序才会在自己本机索引上升级；升级时保留人工决策，不改原始对话。回退对照包为 dist/rollback/DevMemory-pre-r4-B19E0461E4E6.zip，旧包仅在单独测试库中使用。

第五轮的上一版程序备份：dist/rollback/DevMemory-pre-r5-6E7D205CC173.zip（完整 R4，SHA-256 6e7d205cc1738a13d36c97033c4cae1a725dcdc9531e4d39543b36fa7787ce13）。该文件不含个人数据库。需要回退数据时，用升级前独立备份的 SQLite 一致性副本；不要用旧程序直接打开已升级的库。验收只在独立副本上运行，未将升级写入用户正式数据库。

第六轮上一版程序备份：dist/rollback/DevMemory-pre-r6-46AF357B076E.zip（完整 R5，SHA-256 46af357b076e10f75e8002cffb1f437e40ae5ad21f5c667721f13b2fcc1c9fcb）。程序包无个人 SQLite 数据；退回旧程序时，使用升级前一致性索引备份，不用旧程序直接打开已升级的库。本轮真实库验收与运行时历史交叉迁移均在隔离副本进行。

第七轮上一版程序备份：dist/rollback/DevMemory-pre-r7-A29859976879.zip（完整 R6，SHA-256 a29859976879ab08ece3b04cdc37ce23995b9dbf7d4b5f1012adb53929c098e8）。程序包无个人 SQLite 数据；退回旧程序时，使用升级前一致性索引备份，不用旧程序直接打开已升级的库。真实库验收与各历史真实发布运行时升级均在隔离副本进行。

第八轮上一版程序备份：dist/rollback/DevMemory-pre-r8-DBB9DBDA7A96.zip（完整 R7，SHA-256 dbb9dbda7a965fe1debe2a98157d5121d413dfe87c052e6d7362aa74d4d8b600）。程序包不含用户个人数据库；回退时使用升级前一致性索引备份，不用旧程序直接打开已升级库。真实库验收只在一致性隔离副本中执行。

第九轮上一版程序备份：dist/rollback/DevMemory-pre-r9-DFFF8E8154B3.zip（完整 R8，SHA-256 dfff8e8154b39332e7c842ad2aee35acc0e5f44d1ce4fca9adf98bd4cc5c65ef）。新版本添加索引及窗口内私有按需进程；首次升级仍需完成既有隐私核对。程序包不含用户真实数据库或源会话，回退时使用升级前一致性副本，不要用旧版直接打开升级后的库。

第十轮上一版程序备份：dist/rollback/DevMemory-pre-r10-E5DC8057D016.zip（完整 R9，SHA-256 e5dc8057d0164820fea107c1fc92cbfcc729bf94edf3413374d71977c99ef826）。新版本全量同步采用短时本地解析进程和保序写入，无开机服务、不更改客户端全局配置。真实库仅使用隔离一致性副本验收。不要用旧版直接打开新版迁移后的数据库；需要回退时使用升级前的一致性备份。

第十一轮上一版程序备份：dist/rollback/DevMemory-pre-r11-1DB63B6CE860.zip（完整 R10，SHA-256 1db63b6ce8608c059e1944fd159a5d775642e67ed1436c4fc40b80f1fe5bbef8）。仅优化本地解析、排除归一化和已有隐私迁移的工作量；验证使用隔离索引，正式源记录及用户配置不变。回退旧程序应使用升级前一致性备份，不要用旧版本直接打开已升级数据库。
