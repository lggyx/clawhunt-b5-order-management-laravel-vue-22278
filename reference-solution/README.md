# 参考解：栖木家居 · 订单管理接口联调（Laravel 11 + Vue 3）

## 后端（Laravel 11 风格）

- `routes/api.php`：6 个端点（health / orders 列表 / 建单 / 详情 / 状态流转 / stats）
- `app/Http/Controllers/OrderController.php`：控制器（调用 service，统一错误体）
- `app/Http/Requests/StoreOrderRequest.php`：建单校验规则（rules() 数组：customer/note/items/items.*.sku|qty|unit_price）
- `app/Services/OrderService.php`：分页过滤搜索、金额计算、幂等键、状态机流转、统计
- `app/Services/OrderStatusMachine.php`：`TRANSITIONS` 状态机（pending→paid|cancelled、paid→shipped|cancelled、shipped→completed）
- `app/Support/ErrorCode.php`：7 个错误码常量；`app/Exceptions/ApiException.php`：统一错误体
- `config/orders.php`：分页上限（max_page_size 50、default_page_size 10）与 items/qty 上限
- `data/seed.json`：12 条虚构订单

## 前端（Vue 3 + Vite）

- `frontend/src/api/client.js`：fetch 封装（Accept: application/json、Idempotency-Key、error.code 解包为 ApiError）
- `frontend/src/stores/orders.js`：`createOrdersStore(api)`（state/loadOrders/setPage/createOrder/changeStatus）
- `frontend/src/components/OrderList.vue`、`OrderForm.vue`：列表与建单表单

## 运行（有 PHP 8.3 + Composer 环境）

```bash
composer install
cp .env.example .env && php artisan key:generate
php artisan migrate --seed
php artisan serve --port=8000
cd frontend && npm install && npm run dev   # vite 代理 /api → http://localhost:8000
```

离线验收（本机无 PHP 也可复现）：`node ../verifier/run.mjs`（结构化解析 PHP 路由/校验规则/状态机/错误码后由契约执行器执行用例）。
