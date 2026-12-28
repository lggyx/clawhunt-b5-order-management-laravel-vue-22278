# 任务说明：订单管理接口联调（Laravel + Vue · B5 出题单 #13265）

## 背景与目标

「栖木家居」（虚构演示品牌）的订单管理后台由 Laravel 11 提供 REST API、Vue 3 + Vite 提供 SPA 前端。旧版只有两条路由（全量列表、无校验建单），前端把请求与状态逻辑写在组件里。现在需要完成**接口联调**：补齐后端契约（分页过滤搜索、建单校验与金额计算、状态流转状态机、乐观锁、幂等键、统计、统一错误体），并让 Vue 前端的 API 客户端与订单 store 按契约联动。

候选人需在给定初始 workspace（旧版骨架，缺陷以 `TODO(22278)` 标注）上完成。参考解位于 `reference-solution/`，独立验收脚本位于 `verifier/`。

## 初始 workspace 内容

- `workspace/routes/api.php`：旧版只有 `GET /orders`、`POST /orders` 两条路由。
- `workspace/app/Http/Controllers/OrderController.php`：旧版控制器（无校验、无统一错误体、无详情/状态/统计端点）。
- `workspace/app/Services/OrderService.php`：旧版服务（全量列表、建单不计算 `total_cents`、不生成 `order_no`、无状态机/幂等/统计）。
- `workspace/config/orders.php`：缺 `max_page_size` 等契约配置；`workspace/data/seed.json`：12 条虚构订单。
- `workspace/frontend/`：旧版 Vue（`src/api/client.js` 无错误码解包/Idempotency-Key；`src/stores/orders.js` 只有简单 loadOrders；无 dev 代理）。

## 目标接口契约（迁移后必须满足）

统一约定：所有错误响应体 `{"error": {"code": "<错误码>", "message": "<可读说明>"}}`；错误码常量定义在 `app/Support/ErrorCode.php`：`VALIDATION_ERROR`、`INVALID_PARAMS`、`INVALID_TRANSITION`、`NOT_FOUND`、`VERSION_CONFLICT`、`IDEMPOTENCY_CONFLICT`、`INTERNAL_ERROR`。

| 方法 | 路径 | 说明 | 成功 | 失败 |
|---|---|---|---|---|
| GET | `/api/health` | 健康检查 | 200 `{status:"ok", version:"1.0.0"}` | — |
| GET | `/api/orders` | 订单列表：`status`、`q`、`page`、`page_size` | 200 `{items, page, page_size, total, total_pages}` | 422 `INVALID_PARAMS` |
| POST | `/api/orders` | 新建订单（支持 `Idempotency-Key` 头） | 201 `{item}` | 422 `VALIDATION_ERROR` |
| GET | `/api/orders/{id}` | 订单详情 | 200 `{item}` | 404 `NOT_FOUND` |
| PATCH | `/api/orders/{id}/status` | 状态流转（`to` + `version` 乐观锁） | 200 `{item}` | 404 `NOT_FOUND`；409 `VERSION_CONFLICT`；422 `INVALID_TRANSITION` / `VALIDATION_ERROR` |
| GET | `/api/stats` | 统计 | 200 `{total, by_status, revenue_cents}` | — |

### 列表与分页

- `page` 默认 1（≥1 整数）；`page_size` 默认 10，最大 50（`config/orders.php` 的 `max_page_size`）；非法 → 422 `INVALID_PARAMS`。
- `status` 取值 `pending|paid|shipped|completed|cancelled|all`（默认 `all`）；非法 → 422 `INVALID_PARAMS`。
- `q` 对 `order_no` 与 `customer` 大小写不敏感子串匹配；排序 `created_at` 降序、`id` 降序。
- `total_pages = total===0 ? 0 : ceil(total/page_size)`。

### 建单校验与金额（`StoreOrderRequest::rules()`）

| 字段 | 规则 |
|---|---|
| `customer` | `required` `string` `max:80` |
| `note` | `nullable` `string` `max:200` |
| `items` | `required` `array` `min:1` `max:20` |
| `items.*.sku` | `required` `string` `max:40` |
| `items.*.qty` | `required` `integer` `min:1` `max:99` |
| `items.*.unit_price` | `required` `integer` `min:1` `max:1000000` |

- 新建订单：`status="pending"`、`version=1`、`order_no` 形如 `ORD-2026-0013` 递增、`total_cents = Σ qty × unit_price`、`created_at`/`updated_at` 为 ISO 字符串。
- `Idempotency-Key` 头：相同 key 的重复提交返回首次创建的订单，不新建第二单。

### 状态机（`app/Services/OrderStatusMachine.php` 的 `TRANSITIONS`）

- `pending → paid | cancelled`；`paid → shipped | cancelled`；`shipped → completed`；`completed`、`cancelled` 为终态。
- 其余流转（如 `pending → shipped`、`completed → pending`、`cancelled → paid`、`shipped → cancelled`）→ 422 `INVALID_TRANSITION`。
- `PATCH /api/orders/{id}/status` 必须带整数 `version` 且等于当前 `version`（否则 409 `VERSION_CONFLICT`）；成功 `version+1`、`updated_at` 更新；`to` 取值非法 → 422 `VALIDATION_ERROR`。

### 统计

`GET /api/stats` 返回 `{total, by_status:{pending,paid,shipped,completed,cancelled}, revenue_cents}`，其中 `revenue_cents` 为 `paid + shipped + completed` 订单的 `total_cents` 之和。

### 前端契约

- `frontend/src/api/client.js`（CommonJS）：`request()` 携带 `Accept: application/json`，非 2xx 时把统一错误体解包为带 `code`/`message` 的错误对象抛出（`ApiError`）；`orderApi.createOrder(payload, idempotencyKey)` 携带 `Idempotency-Key` 头；`orderApi` 提供 `listOrders/getOrder/createOrder/changeStatus/stats`。
- `frontend/src/stores/orders.js`（CommonJS）导出 `createOrdersStore(api)`：`state = {loading:false, error:null, orders:[], page:1, total:0, item:null}`；暴露 `state`、`loadOrders(params)`、`setPage(n)`、`createOrder(payload, idempotencyKey)`、`changeStatus(id, to, version)`；请求成功更新 `state.orders/page/total/item` 且 `error=null`，失败时 `state.error` 为错误码字符串（如 `VALIDATION_ERROR`、`INVALID_TRANSITION`），`loading` 在结束后复位。
- `frontend/vite.config.js`：dev 代理 `/api` → `http://localhost:8000`。

## 交付要求

1. 四件套齐全：任务说明、初始 workspace、参考解、verifier。
2. 离线可复现：`node verifier/run.mjs` 纯 Node 零依赖（无 PHP/Composer 也可确定性复现）；同时提供完整 Laravel/Vue 源码与有 PHP 8.3 + Composer 环境的启动说明。
3. `verifier/run.mjs` 采用**离线运行时自检**：`verifier/lib/php-parse.mjs` 结构化解析 PHP（`return` 数组、`const` 数组/字符串、`Route::` 路由），`verifier/lib/contract.mjs` 契约执行器用解析出的路由表、校验规则、状态机表执行用例（校验用例 10 条 + 状态机用例 9 条 + 路由 6 条），并对前端 store 做动态 import 行为断言；对 `workspace` 与 `verifier/negatives/` 负例必须大量失败。
4. 附来源与授权说明：全部源码与数据自写，MIT 许可，纯虚构数据，无真实生产数据、有效凭证或隐私。

## 验收标准（5 条）

1. 四件套齐全且 README 列明文件用途。
2. `node verifier/run.mjs` 对参考解全绿（exit 0），对初始 workspace 与负例明确失败（exit 非 0）。
3. 断言 30+ 条：文件完整性、种子自洽、路由表 6、校验用例 10、状态机用例 9、错误码与配置、前端 store 行为 4、反规避 2。
4. 不同正确实现均可通过（verifier 仅依赖本文件契约与解析出的规则数据/模块导出契约）。
5. 来源与授权说明齐备。

## 离线自检验收说明

本机评测环境无 PHP/Composer，verifier 采用**离线运行时自检**：`verifier/lib/php-parse.mjs` 用纯 Node 解析 PHP 配置与常量（`return [...]`、`const NAME = [...]`、`const NAME = '...'`、`Route::get(...)`），`verifier/lib/contract.mjs` 把解析出的校验规则（`StoreOrderRequest::rules()`）与状态机（`OrderStatusMachine::TRANSITIONS`）交给规则引擎执行 10 条校验用例与 9 条状态机用例，并用 `hasRoute` 校验 6 条路由；前端 store 通过动态 import + fake api 执行行为断言。`node verifier/run.mjs` 输出 `=== 结果（label）：N passed, M failed ===`，exit 0/1；`node verifier/run-offline-demo.mjs [target]` 可单独运行解析表与用例执行演示。参考解实跑取证见 `verifier-output.txt`。
