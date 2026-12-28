# ClawHunt 22278 — 「Laravel + Vue 订单管理接口联调」出题单交付包

本交付是一套完整的「Laravel + Vue 接口联调」评测题：任务说明、初始 workspace（旧版骨架）、参考解（Laravel 11 + Vue 3 完整源码）、独立离线 verifier 与运行取证。品牌「栖木家居」为虚构演示品牌。

## 目录结构

```
22278/
├── task.md                     # 任务说明（背景/初始 workspace/完整契约/交付要求/验收标准/离线自检说明）
├── workspace/                  # 初始 workspace：旧版骨架（TODO(22278) 标注）
│   ├── routes/api.php、app/、config/orders.php、data/seed.json（12 条虚构订单）
│   └── frontend/               # 旧版 Vue 3（client.js 无错误码解包、store 只有 loadOrders、无 dev 代理）
├── reference-solution/         # 参考解：6 端点 + 校验规则 + 状态机 + 错误码 + 前端 client/store
│   ├── routes/api.php、app/Http/Controllers/OrderController.php
│   ├── app/Http/Requests/StoreOrderRequest.php（rules() 校验规则）
│   ├── app/Services/OrderService.php、OrderStatusMachine.php（TRANSITIONS）
│   ├── app/Support/ErrorCode.php、app/Exceptions/ApiException.php、config/orders.php
│   └── frontend/src/api/client.js、frontend/src/stores/orders.js、components/、vite.config.js
├── verifier/
│   ├── run.mjs                 # 独立离线验收脚本（Node 原生零依赖，37 条断言，--target/--label 参数）
│   ├── lib/php-parse.mjs       # 纯 Node 的 PHP 解析器（return 数组 / const 数组 / const 字符串 / Route:: 路由）
│   ├── lib/contract.mjs        # 契约执行器：解析路由/校验规则/状态机/错误码后执行用例（规则引擎）
│   ├── run-offline-demo.mjs    # 可直接运行的离线示例：打印解析表与用例执行结果
│   └── negatives/
│       ├── incomplete/         # 负例 1：未修复的 workspace 副本
│       └── hardcoded/          # 负例 2：注释诱饵/硬编码规避版
├── verifier-output.txt         # 参考解实跑取证（37/37 PASS，exit 0）
├── README.md / LICENSE         # 本文件与 MIT 授权
└── solution-body.json          # 平台提交体
```

## 快速验证（离线自检：无需 PHP/Composer，Node 18+ 即可）

```bash
node verifier/run.mjs                                                  # 参考解：37/37 PASS，exit 0
node verifier/run.mjs --target workspace --label workspace             # 初始骨架：10/37（27 失败），exit 1
node verifier/run.mjs --target verifier/negatives/hardcoded --label hardcoded     # 规避负例：11/37（26 失败），exit 1
node verifier/run-offline-demo.mjs                                     # 离线示例：解析表 + 校验用例 10/10 + 状态机用例 9/9，exit 0
node verifier/run-offline-demo.mjs workspace                           # 离线示例：workspace 用例大量失败，exit 1
```

## 在有 PHP 8.3 + Composer 环境的真实运行（可选）

```bash
cd reference-solution
composer install
cp .env.example .env && php artisan key:generate
php artisan migrate --seed          # 载入 data/seed.json 虚构订单
php artisan serve --port=8000
cd frontend && npm install && npm run dev   # vite 代理 /api → http://localhost:8000
```

## 验收对照表（对应 task.md 五条标准）

| # | 验收标准 | 证据 | 结果 |
|---|---|---|---|
| 1 | 任务说明、初始 workspace、参考解、verifier 齐全 | 目录结构四件套 + README 列明用途 | PASS |
| 2 | 环境能独立启动并稳定复现 | 离线自检纯 Node 可复现（verifier-output.txt exit 0）；同时提供完整 Laravel/Vue 源码与部署说明供有 PHP 8.3 + Composer 环境真实运行 | PASS |
| 3 | verifier 独立设计，覆盖功能与回归、正确性 | 37 条断言：完整性/种子/契约自检 4、路由表 6、校验用例 10（解析 rules() 后由规则引擎执行）、状态机用例 9（解析 TRANSITIONS 后执行）、错误码与配置 2、前端 store 行为 4（动态 import + fake api）、反规避 2 | PASS |
| 4 | 不完整实现与规避测试不通过；不同正确实现均通过 | workspace 10/37（27 失败）、hardcoded 11/37（26 失败）均 exit 1；verifier 只依赖 task.md 契约与解析出的规则数据/模块导出，不绑定参考解文件措辞 | PASS |
| 5 | 附来源与授权说明 | LICENSE（MIT, Copyright (c) 2026 lggyx）+ 本节声明 | PASS |

## 离线自检的设计说明

本机评测环境无 PHP/Composer，verifier 采用**离线运行时自检**：`verifier/lib/php-parse.mjs` 用纯 Node 解析 PHP 配置与常量（`return [...]` 数组、`const NAME = [...]`、`const NAME = '...'`、`Route::get/post/patch(...)`）；`verifier/lib/contract.mjs` 契约执行器把解析出的 `StoreOrderRequest::rules()` 校验规则与 `OrderStatusMachine::TRANSITIONS` 状态机交给规则引擎，真实执行 10 条校验用例（缺字段/超长/超量/非整数/嵌套 items.* 规则）与 9 条状态机用例（合法/非法流转），并用 `hasRoute` 校验 6 条路由（路径参数 {id}/{order} 通配）。关键设计：

- **确定性**：纯 Node 原生模块（node:fs/node:path），零 npm 依赖，不拉子进程，任何机器同结果。
- **契约对齐**：断言全部来自 task.md 契约（6 端点、7 错误码、校验规则表、状态机表、前端 store 导出契约），对「按契约完成的任意正确修复」都通过，不绑定参考解措辞。
- **反规避**：解析前剥离 PHP 注释——把路由/规则/错误码写在注释里的「规避诱饵」不会被解析到；硬编码负例 26 条失败即为实证。
- **离线示例**：`node verifier/run-offline-demo.mjs` 可单独运行：打印解析出的路由表/校验规则/状态机，并对参考解输出「校验用例 10/10，状态机用例 9/9，结果 PASS」（exit 0），对 workspace 输出大量 FAIL（exit 1）。

## 来源与合规声明

全部源码、配置、脚本、文档与种子数据由本人从零编写。订单、客户名、SKU 均为虚构演示数据，不含任何真实生产数据、个人隐私或第三方闭源素材；以 MIT 许可证授权模型训练、评测与改写加工。
