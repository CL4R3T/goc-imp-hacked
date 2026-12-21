# Game of Chance · Impossible Predictor

通过事件 seed 预测 Impossible 结果的油猴面板。

当前脚本 **v1.3.0** 适配游戏最新版本 **v0.31.7**（截止2026/12/12）支持12种游戏模式，215 张卡牌收藏。并更新了「筛选0Mega」模式，自动列出在Plinko模式下可以结算为0Mega的结果。

**安装脚本**：如果你已安装Tampermonkey，可以通过直接左键点击[最新发布版](https://github.com/CL4R3T/goc-imp-hacked/releases/latest/download/goc-impossible-predictor.user.js)直接安装；或是复制该链接，在Tampermonkey插件“管理面板”-“实用工具”-“从URL安装”中粘贴并安装。

首次打开游戏主界面时，右下角就会显示 **Imp 预测** 按钮，点击即可展开预测面板。进入 Impossible 事件时面板会自动展开，并暂时禁止自动化处理 Impossible 事件，退出该事件即可恢复。

## 自动化处理 Impossible

本脚本支持自动化处理 Impossible 事件，通过游戏自身动作完成开局、小游戏、开卡、可选转盘和领取。并含有基本的自动化策略设定，可以由玩家自行修改。

「决策模式」可以在「预测」页顶部切换。

- **手动模式**可以选择特定 Imp，在下面直接显示该 Imp 在四种小游戏中的**最多Mega**与**新卡优先**两种目标下的路线和结果。玩家需要自行手动处理 Imp.
- **决策模式**可以选择一个待开的 Imp，按所设定的评分策略，展示评分最高的至多五个结算方案，对于每一种卡牌结果（无新卡视为同一种），只显示评分最高的那条。玩家需要自行选择方案，剩下的流程会自动完成。玩家也可以通过下方「预测详情」观察手动模式提供的预测。
- **自动模式**显示按概率从稀有到常见排列的待开清单。玩家可以取消勾选部分Imp。点「开始自动处理」后，按排列顺序依次处理所勾选的 Imp，遵循所设定的策略。

决策模式和自动模式下方的「开启日志」会保留本次打开页面期间的领取结果，最新记录在上方。

### 筛选0Mega

**总所周知，Plinko是有概率结算出0 Mega数的**。如果Imp的初始等级是0，那它分别有0.252609%、0.016340%的概率在第2、3次的位置失败并得到0 Mega。总计发生概率只有0.268949%，**大约372个Imp中才会出一个**。

如果你想要收集这个超低概率事件，可以在标题行中点击「筛选0Mega」模式，下面就会自动列出可行的Imp。剩下的就交给你手动开启啦。

由于开发者Imp库存过少，所以并没有办法对该功能进行测试，只能希望他没有bug（（（

### 结算策略设定

可设定各游玩方案之间的优先级，分为三种模式：

- 折算价值（Mega数 加上新卡的价值，默认 100）
- 新卡优先
- Mega 数优先

目前所有新卡的价值都是一样的，不做区分。

### 转盘策略设定

也分为三种模式：

- 指定目标币种：永远优先roll到指定目标，无视成本高低。
- 不进行转盘：直接领取原币种。
- 加权模式：智能权衡 Mega 数与付出的 token 成本，评分公式为「Mega × 币种权重 − 最少 Token × 单 Token 成本」，可以设定12种货币的权重（例如更容易出imp的优先，或是需要刷全收集的优先）。可以设定token的成本（默认50），在mega数较少的时候可以节约token。

## 参与开发

### 目录结构

```text
.github/workflows   main 分支自动构建与发布
src/                预测逻辑、规则和面板源码
scripts/            构建和 CLI 入口
tests/              规则、预测及浏览器测试
examples/           CLI 示例输入
docs/               使用说明、机制解析和预览
artifacts/          通常存放自动产生的分析文件
dist/               本地构建产出目录
```

### 快速开始

需要 Node.js 20 或以上版本。构建、预测 CLI 和 `npm test` 只使用 Node.js；自动核对及浏览器测试需要安装开发依赖：

```sh
npm install
```

仅运行浏览器测试时，还需安装测试浏览器：

```sh
npx playwright install chromium
```

### 版本更新

游戏版本更新时需要下载最新版本主包`index-xxx.js`，可直接用 `npm run audit:game -- "js文件路径"` 核对。[自动核对使用说明](docs/game-build-audit.md)包含报告解读和退出码。该工具只检查本地主包，不执行游戏或修改兼容白名单；独立页面分块和真实状态接入仍需另行确认。

### 测试

浏览器测试可通过 `PLAYWRIGHT_MODULE_PATH` 和 `BROWSER_EXECUTABLE_PATH` 分别指定 Playwright 和浏览器路径；也会尝试使用本机随附运行库。

目前支持的的npm命令如下：

| 命令 | 用途 |
| --- | --- |
| `npm run build` | 合并规则、预测器、摘要和面板，生成油猴脚本 |
| `npm test` | 验证规则、预测结果、摘要及转盘最少关闭组合 |
| `npm run test:browser` | 验证面板交互、状态更新和只读行为 |
| `npm run check` | 构建并运行全部测试 |
| `npm run verify:game` | 默认从 `artifacts/index-CfeMp2wh.js` 提取规则，对照验证 1,000 个种子。也可传入已核对的 v0.31.0、v0.31.1、v0.31.2 或 v0.31.6 主包，需安装开发依赖 |
| `npm run audit:game -- "新版主包路径"` | 自动匹配新版规则、依赖、调用及可识别写入路径，生成分项报告；无需维护新版变量名，需安装开发依赖 |
| `npm run test:audit` | 验证自动匹配、变化拦截、未知输入和报告；不需要浏览器 |

### 使用 CLI

示例：

```sh
npm run predict -- examples/event.json artifacts/prediction-example-result.json
```

## 文档

- [面板安装和使用](docs/userscript.md)
- [Impossible 机制解析](docs/game-mechanics.md)
- [已知 seed 的预测原理](docs/seed-prediction.md)
- [游戏主包规则自动核对](docs/game-build-audit.md)

游戏版本与内置规则版本不一致时，脚本默认停止预测并提示核对。使用构造数据进行了验证，尚未在用户真实游戏存档上实测。
