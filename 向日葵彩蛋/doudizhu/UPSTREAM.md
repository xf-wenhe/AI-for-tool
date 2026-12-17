# 三人斗地主：规则来源与差异

本例的部分牌局算法移植自 [linzhipeng/doudizhu](https://github.com/linzhipeng/doudizhu)，固定版本 `0d81437dda008c161072c787f768de8f402a85b5`。

**SPDX: MIT · Copyright (c) 2017 linzhipeng**。本目录的 [LICENSE.upstream](LICENSE.upstream) 与[上游原件](https://github.com/linzhipeng/doudizhu/blob/0d81437dda008c161072c787f768de8f402a85b5/LICENSE)一致。复制或分发包含这些算法的模块时，请一并保留该版权声明和许可全文。

## 移植范围

上游是 JavaScript 规则库。本例将以下算法转为 [main.json](main.json) 中由 Flutter 宿主解释的受限 JSON 指令；不需要 Node.js、JavaScript 引擎、远程服务或模型。界面、叫分和电脑玩家决策不来自该库。

| 上游 doudizhu.js | 本例行为 |
| --- | --- |
| [getShuffleCards](https://github.com/linzhipeng/doudizhu/blob/0d81437dda008c161072c787f768de8f402a85b5/doudizhu.js#L132-L144) | 逐张建立洗牌序列。加入第 i 张牌时，用本地伪随机序列在 0 到 i 中选一个位置，把原位置的牌移到末尾，再写入新牌。 |
| [dealCards](https://github.com/linzhipeng/doudizhu/blob/0d81437dda008c161072c787f768de8f402a85b5/doudizhu.js#L212-L239) | 前 51 张按序轮发给三人，每人 17 张；最后 3 张为底牌。 |
| [getCardType](https://github.com/linzhipeng/doudizhu/blob/0d81437dda008c161072c787f768de8f402a85b5/doudizhu.js#L247-L482) | `classify(cards)` 按点数计数，结合张数、连续性和带牌判断牌型；返回牌型、主体最高点数和总张数。 |
| [beat](https://github.com/linzhipeng/doudizhu/blob/0d81437dda008c161072c787f768de8f402a85b5/doudizhu.js#L486-L503) | `beat(候选牌型, 上家牌型)` 的参数顺序与上游相反。王炸最大，其次是炸弹；常规牌只在类型与张数相同时比较主体，带牌不参与比较。 |

## 本例约定与修正

- 牌 ID 为 0 至 53。前 52 张每四张为同一点数，按 3、4、…、A、2 排列；52 为小王，53 为大王。比较使用数值点数，三带二比较三张的点数而非张数。
- 顺子至少 5 张，连对至少 3 对，飞机主体至少 2 组三张。连续段只能从 3 到 A。允许合法的 18 或 20 张长牌型，不照搬原来“达到 17 张即拒绝”的限制。
- 飞机带单允许把一对拆为两张，也可带大小王；带牌与主体不同点，单翅不能含三张或四张同点牌。带对需各对点数互异。四带两对也要求两个不同点数的对子，不能用第二副炸弹替代。

## 回归

在项目根目录执行 `flutter test --no-pub test/setup/doudizhu_upstream_test.dart`。测试仅在内存里加入口以调用实际模块函数，覆盖固定种子洗牌、轮发位置、非法牌 ID、牌型、连续段边界、带牌与压制优先级，不把上游运行时代码作为测试依赖。
