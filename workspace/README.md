# 栖木家居 · 订单管理（旧版，迁移起点）

Laravel 11 API + Vue 3 SPA 的旧版骨架：只有 GET/POST `/orders` 两条路由，列表全量返回无分页无过滤，建单不校验、不计算金额、无幂等键，无状态流转与统计端点，前端无错误码解包与 dev 代理。

## 迁移目标（见 ../task.md）

按契约补齐：6 个端点、校验规则（StoreOrderRequest）、状态机（OrderStatusMachine::TRANSITIONS）、错误码常量（ErrorCode）、分页/过滤/搜索、金额计算与幂等键、统计；前端 client 解包 error.code 并携带 Idempotency-Key，store 提供 loadOrders/setPage/createOrder/changeStatus。`data/seed.json` 为 12 条虚构订单种子数据。
