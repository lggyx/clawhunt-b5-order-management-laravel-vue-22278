// 独立离线验收 verifier（Laravel + Vue 订单管理接口联调 · ClawHunt 22278）
//
// 设计：离线运行时自检（不依赖 PHP/Composer/服务）
//   - verifier/lib/php-parse.mjs：纯 Node 的 PHP 解析器（return 数组、const 数组、const 字符串、Route:: 路由）
//   - verifier/lib/contract.mjs：契约执行器——解析 routes/api.php / StoreOrderRequest::rules() /
//     OrderStatusMachine::TRANSITIONS / ErrorCode / config/orders.php，再用规则引擎执行校验用例与状态机用例
//   - 前端 store 用 Node 直接 import 并注入 fake api 做行为断言
//
// 用法：
//   node verifier/run.mjs                                  # 默认验收 reference-solution
//   node verifier/run.mjs --target workspace --label workspace
//   node verifier/run.mjs --target verifier/negatives/hardcoded --label hardcoded
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  parseLaravel,
  runValidationCases,
  runTransitionCases,
  hasRoute,
} from './lib/contract.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const targetArg = arg('target', 'reference-solution');
const target = path.resolve(root, targetArg);
const label = arg('label', targetArg);

let passed = 0;
let failed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('PASS  ' + name);
  } catch (e) {
    failed += 1;
    failures.push(name + ': ' + e.message);
    console.log('FAIL  ' + name + ' - ' + e.message);
  }
}

async function testAsync(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log('PASS  ' + name);
  } catch (e) {
    failed += 1;
    failures.push(name + ': ' + e.message);
    console.log('FAIL  ' + name + ' - ' + e.message);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed');
}

function read(rel) {
  return fs.readFileSync(path.join(target, rel), 'utf8');
}

function has(rel) {
  return fs.existsSync(path.join(target, rel));
}

if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
  console.log('FATAL 被测目录不存在: ' + target);
  process.exit(2);
}

console.log('=== 验收对象: ' + label + ' (' + targetArg + ') ===');

// ---------- A. 工程完整性与契约自检 ----------

test('A1 关键源码文件齐全（路由/控制器/校验请求/状态机/错误码/前端 client 与 store）', () => {
  for (const f of [
    'routes/api.php',
    'app/Http/Controllers/OrderController.php',
    'app/Http/Requests/StoreOrderRequest.php',
    'app/Services/OrderStatusMachine.php',
    'app/Services/OrderService.php',
    'app/Support/ErrorCode.php',
    'frontend/src/api/client.js',
    'frontend/src/stores/orders.js',
  ]) {
    assert(has(f), '缺少 ' + f);
  }
});

test('A2 种子数据 seed.json 自洽（12 条、id 唯一、状态合法、total_cents=Σqty×unit_price）', () => {
  const data = JSON.parse(read('data/seed.json'));
  assert(Array.isArray(data.orders) && data.orders.length === 12, 'orders 应为 12 条');
  const ids = data.orders.map((o) => o.id);
  assert(new Set(ids).size === ids.length, 'id 不唯一');
  const statuses = ['pending', 'paid', 'shipped', 'completed', 'cancelled'];
  for (const o of data.orders) {
    assert(statuses.includes(o.status), `订单 ${o.id} 状态非法: ${o.status}`);
    const sum = o.items.reduce((s, it) => s + it.qty * it.unit_price, 0);
    assert(sum === o.total_cents, `订单 ${o.id} total_cents=${o.total_cents} 应为 ${sum}`);
  }
});

test('A3 task.md 契约完整（端点、错误码、状态机、验收标准）', () => {
  const taskPath = path.join(root, 'task.md');
  assert(fs.existsSync(taskPath), '缺少 task.md');
  const t = fs.readFileSync(taskPath, 'utf8');
  for (const kw of ['/api/orders', '/api/stats', 'VALIDATION_ERROR', 'INVALID_TRANSITION', 'VERSION_CONFLICT', 'TRANSITIONS', '验收标准']) {
    assert(t.includes(kw), 'task.md 缺少契约关键字: ' + kw);
  }
});

test('A4 verifier 自身契约：使用契约执行器并支持 --target 参数', () => {
  const self = fs.readFileSync(path.join(__dirname, 'run.mjs'), 'utf8');
  assert(self.includes('runValidationCases') && self.includes('runTransitionCases'), 'verifier 未调用契约执行器');
  assert(self.includes("--' + name"), 'verifier 未实现 --target 参数化');
});

// ---------- B. 路由表（解析 routes/api.php 后执行） ----------

const parsed = parseLaravel(target);

test('B1 解析路由表：routes/api.php 至少 6 条路由', () => {
  assert(parsed.routes.length >= 6, '解析到 ' + parsed.routes.length + ' 条: ' + JSON.stringify(parsed.routes));
});

for (const [name, method, p] of [
  ['B2 GET /health', 'GET', '/health'],
  ['B3 GET /orders（列表）', 'GET', '/orders'],
  ['B4 POST /orders（建单）', 'POST', '/orders'],
  ['B5 GET /orders/{id}（详情）', 'GET', '/orders/{id}'],
  ['B6 PATCH /orders/{id}/status（状态流转）', 'PATCH', '/orders/{id}/status'],
]) {
  test(name + ' 路由已注册', () => {
    assert(hasRoute(parsed.routes, method, p), `未找到 ${method} ${p}；已解析: ${JSON.stringify(parsed.routes)}`);
  });
}

// ---------- C. 校验规则（解析 StoreOrderRequest::rules() 后由规则引擎执行用例） ----------

const valResults = runValidationCases(parsed.rules);
assert(valResults.length === 10, 'validation cases 应 10 条');
for (const c of valResults) {
  test(`C 校验用例「${c.name}」`, () => {
    assert(c.pass, `期望 ${c.expect}，规则引擎推导结果 ${c.got}（rules=${JSON.stringify(Object.keys(parsed.rules))}）`);
  });
}

// ---------- D. 状态机（解析 OrderStatusMachine::TRANSITIONS 后执行用例） ----------

const trResults = runTransitionCases(parsed.transitions);
assert(trResults.length === 9, 'transition cases 应 9 条');
for (const c of trResults) {
  test(`D 状态机用例「${c.name}」`, () => {
    assert(c.pass, `期望 ${c.expect}，TRANSITIONS 推导结果 ${c.got}（transitions=${JSON.stringify(parsed.transitions)}）`);
  });
}

// ---------- E. 错误码与分页配置 ----------

test('E1 ErrorCode 常量齐全（7 个错误码）', () => {
  for (const code of ['VALIDATION_ERROR', 'INVALID_PARAMS', 'INVALID_TRANSITION', 'NOT_FOUND', 'VERSION_CONFLICT', 'IDEMPOTENCY_CONFLICT', 'INTERNAL_ERROR']) {
    assert(parsed.errorCodes.includes(code), '缺少错误码 ' + code + '；已解析: ' + JSON.stringify(parsed.errorCodes));
  }
});

test('E2 config/orders.php 分页配置（max_page_size=50、default_page_size=10）', () => {
  assert(Number(parsed.config.max_page_size) === 50, 'max_page_size=' + parsed.config.max_page_size);
  assert(Number(parsed.config.default_page_size) === 10, 'default_page_size=' + parsed.config.default_page_size);
});

// ---------- F. 前端 store 行为（动态 import + fake api 执行） ----------

let storeMod = null;
try {
  const mod = await import(pathToFileURL(path.join(target, 'frontend/src/stores/orders.js')).href + '?t=' + Date.now());
  storeMod = mod.createOrdersStore ? mod : (mod.default || mod);
} catch (e) {
  storeMod = null;
}

function makeFakeApi() {
  const calls = [];
  return {
    calls,
    async listOrders(params) {
      calls.push(['listOrders', params]);
      return { items: [{ id: 'ORD-2026-0001', status: 'pending' }, { id: 'ORD-2026-0002', status: 'paid' }], page: params.page || 1, total: 2 };
    },
    async createOrder(payload, key) {
      calls.push(['createOrder', payload, key]);
      if (payload && payload.bad) { const e = new Error('validation failed'); e.code = 'VALIDATION_ERROR'; throw e; }
      return { item: { id: 'ORD-2026-0013', status: 'pending', version: 1 } };
    },
    async changeStatus(id, to, version) {
      calls.push(['changeStatus', id, to, version]);
      if (to === 'completed' && version === 1) { const e = new Error('bad transition'); e.code = 'INVALID_TRANSITION'; throw e; }
      return { item: { id, status: to, version: version + 1 } };
    },
  };
}

await testAsync('F1 store 初始状态（loading=false/error=null/orders=[]/page=1/total=0）', async () => {
  assert(storeMod && typeof storeMod.createOrdersStore === 'function', '缺少 createOrdersStore 导出');
  const store = storeMod.createOrdersStore(makeFakeApi());
  const s = store.state;
  assert(s && s.loading === false && s.error === null && Array.isArray(s.orders) && s.orders.length === 0 && s.page === 1 && s.total === 0,
    '初始 state: ' + JSON.stringify(s));
});

await testAsync('F2 loadOrders 成功：state.orders/total/page 更新且 error=null', async () => {
  const store = storeMod.createOrdersStore(makeFakeApi());
  await store.loadOrders();
  assert(store.state.orders.length === 2 && store.state.total === 2 && store.state.page === 1 && store.state.error === null && store.state.loading === false,
    'loadOrders 后: ' + JSON.stringify(store.state));
});

await testAsync('F3 createOrder 失败时 state.error=VALIDATION_ERROR', async () => {
  const store = storeMod.createOrdersStore(makeFakeApi());
  await store.createOrder({ bad: true }, 'key-1');
  assert(store.state.error === 'VALIDATION_ERROR', 'error=' + store.state.error);
});

await testAsync('F4 setPage(2) 翻页 + changeStatus 失败映射 INVALID_TRANSITION', async () => {
  const api = makeFakeApi();
  const store = storeMod.createOrdersStore(api);
  await store.setPage(2);
  assert(store.state.page === 2 && api.calls.some((c) => c[0] === 'listOrders' && c[1].page === 2), 'setPage 未触发第 2 页请求: ' + JSON.stringify(api.calls));
  await store.changeStatus('ORD-2026-0001', 'completed', 1);
  assert(store.state.error === 'INVALID_TRANSITION', 'error=' + store.state.error);
});

// ---------- G. 反规避 ----------

test('G1 修复态无 TODO(22278) 残留', () => {
  const leftovers = [];
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) { if (!['node_modules', '.git'].includes(ent.name)) walk(p); continue; }
      if (!/\.(php|js|vue)$/.test(ent.name)) continue;
      if (fs.readFileSync(p, 'utf8').includes('TODO(22278)')) leftovers.push(path.relative(target, p));
    }
  }
  walk(target);
  assert(leftovers.length === 0, '仍有未修复标记: ' + leftovers.join(', '));
});

test('G2 前端 client.js 解包统一错误体（error.code）并携带 Idempotency-Key', () => {
  assert(has('frontend/src/api/client.js'), '缺少 frontend/src/api/client.js');
  const c = read('frontend/src/api/client.js');
  assert(/error\.code|err\.code|\.code\s*=/.test(c), 'client.js 未解包 error.code');
  assert(/Idempotency-Key/.test(c), 'client.js 未支持 Idempotency-Key');
});

console.log(`\n=== 结果（${label}）：${passed} passed, ${failed} failed ===`);
if (failed > 0) {
  console.log('失败项：\n- ' + failures.join('\n- '));
  process.exit(1);
}
process.exit(0);
