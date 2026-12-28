// 契约执行器（纯 Node，离线运行时自检）：
// 1) 解析 Laravel 源码里的真实规则数据：routes/api.php 路由表、StoreOrderRequest::rules() 校验规则、
//    OrderStatusMachine::TRANSITIONS 状态机、ErrorCode 常量、config/orders.php 分页配置；
// 2) 用规则引擎执行校验用例与状态机用例（用解析出的规则数据推导结果，不是 grep 字符串）。
import fs from 'node:fs';
import path from 'node:path';
import {
  parseRoutes,
  parseReturnArrayIn,
  parseConstArray,
  parseConstStrings,
  parsePhpConfig,
} from './php-parse.mjs';

function readIf(dir, rel) {
  const p = path.join(dir, rel);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
}

export function parseLaravel(dir) {
  const routesSrc = readIf(dir, 'routes/api.php');
  const reqSrc = readIf(dir, 'app/Http/Requests/StoreOrderRequest.php');
  const smSrc = readIf(dir, 'app/Services/OrderStatusMachine.php');
  const ecSrc = readIf(dir, 'app/Support/ErrorCode.php');
  const cfgSrc = readIf(dir, 'config/orders.php');
  const routes = routesSrc ? parseRoutes(routesSrc) : [];
  const rules = reqSrc ? parseReturnArrayIn(reqSrc, 'function rules') || {} : {};
  const transitions = smSrc ? parseConstArray(smSrc, 'TRANSITIONS') || {} : {};
  const errorCodes = ecSrc ? Object.values(parseConstStrings(ecSrc)) : [];
  const config = cfgSrc ? parsePhpConfig(cfgSrc).value || {} : {};
  return { routes, rules, transitions, errorCodes, config };
}

export function normalizeTokens(raw) {
  if (Array.isArray(raw)) return raw.map(String);
  if (raw && typeof raw === 'object') return Object.values(raw).map(String);
  return String(raw).split('|');
}

function checkValue(tokens, val) {
  const has = (t) => tokens.includes(t);
  const missing = val === undefined || val === null || val === '';
  if (missing) {
    if (has('nullable')) return true;
    if (has('required')) return false;
    return true;
  }
  if (has('string') && typeof val !== 'string') return false;
  if (has('integer') && !Number.isInteger(val)) return false;
  if (has('array') && !Array.isArray(val)) return false;
  for (const t of tokens) {
    const m = t.match(/^(max|min):(\d+)$/);
    if (!m) continue;
    const n = Number(m[2]);
    if (Array.isArray(val)) {
      if (m[1] === 'max' ? val.length > n : val.length < n) return false;
    } else if (typeof val === 'string') {
      if (m[1] === 'max' ? val.length > n : val.length < n) return false;
    } else if (typeof val === 'number') {
      if (m[1] === 'max' ? val > n : val < n) return false;
    }
  }
  return true;
}

// 用解析出的 rules 执行校验用例：返回 {ok, failed:[field]}
export function evalFieldRules(rules, body) {
  const failed = [];
  for (const [field, raw] of Object.entries(rules)) {
    const tokens = normalizeTokens(raw);
    if (field.includes('.*.')) {
      const [arrName, sub] = field.split('.*.');
      const arr = body[arrName];
      if (!Array.isArray(arr)) {
        if (!tokens.includes('nullable')) failed.push(field);
        continue;
      }
      for (const item of arr) {
        if (!checkValue(tokens, item ? item[sub] : undefined)) {
          failed.push(field);
          break;
        }
      }
      continue;
    }
    if (!checkValue(tokens, body[field])) failed.push(field);
  }
  return { ok: failed.length === 0, failed };
}

const ITEM_OK = { sku: 'SKU-101', qty: 1, unit_price: 100 };
const BODY_OK = { customer: '林小满', items: [ITEM_OK] };

// 校验用例表：expect=ok 表示合法请求应通过校验；expect=fail 表示应被规则拒绝
export const VALIDATION_CASES = [
  { name: '合法请求通过', body: BODY_OK, expect: 'ok' },
  { name: '缺 customer 应拒绝', body: { items: [ITEM_OK] }, expect: 'fail', field: 'customer' },
  { name: 'customer 超 80 应拒绝', body: { customer: 'x'.repeat(81), items: [ITEM_OK] }, expect: 'fail', field: 'customer' },
  { name: 'items 空数组应拒绝', body: { customer: 'ok', items: [] }, expect: 'fail', field: 'items' },
  { name: 'items 超 20 项应拒绝', body: { customer: 'ok', items: Array.from({ length: 21 }, () => ITEM_OK) }, expect: 'fail', field: 'items' },
  { name: 'qty=0 应拒绝', body: { customer: 'ok', items: [{ ...ITEM_OK, qty: 0 }] }, expect: 'fail', field: 'items.*.qty' },
  { name: 'qty=100 应拒绝', body: { customer: 'ok', items: [{ ...ITEM_OK, qty: 100 }] }, expect: 'fail', field: 'items.*.qty' },
  { name: 'unit_price 非整数应拒绝', body: { customer: 'ok', items: [{ ...ITEM_OK, unit_price: 1.5 }] }, expect: 'fail', field: 'items.*.unit_price' },
  { name: 'note 超 200 应拒绝', body: { customer: 'ok', note: 'n'.repeat(201), items: [ITEM_OK] }, expect: 'fail', field: 'note' },
  { name: '缺 items.sku 应拒绝', body: { customer: 'ok', items: [{ qty: 1, unit_price: 100 }] }, expect: 'fail', field: 'items.*.sku' },
];

export function runValidationCases(rules) {
  return VALIDATION_CASES.map((c) => {
    const res = evalFieldRules(rules, c.body);
    const pass = c.expect === 'ok' ? res.ok : !res.ok && res.failed.includes(c.field);
    return { name: c.name, expect: c.expect, got: res.ok ? 'ok' : 'fail:' + res.failed.join(','), pass };
  });
}

export const TRANSITION_CASES = [
  { from: 'pending', to: 'paid', expect: true },
  { from: 'pending', to: 'cancelled', expect: true },
  { from: 'paid', to: 'shipped', expect: true },
  { from: 'paid', to: 'cancelled', expect: true },
  { from: 'shipped', to: 'completed', expect: true },
  { from: 'pending', to: 'shipped', expect: false },
  { from: 'completed', to: 'pending', expect: false },
  { from: 'cancelled', to: 'paid', expect: false },
  { from: 'shipped', to: 'cancelled', expect: false },
];

export function runTransitionCases(transitions) {
  return TRANSITION_CASES.map((c) => {
    const allowed = (transitions[c.from] ? Object.values(transitions[c.from]) : []).includes(c.to);
    return { name: `${c.from}→${c.to}`, expect: c.expect ? 'allow' : 'deny', got: allowed ? 'allow' : 'deny', pass: allowed === c.expect };
  });
}

// 路由匹配（{id}/{order} 等路径参数视为通配）
export function hasRoute(routes, method, contractPath) {
  const norm = (p) => p.replace(/\{[^}]+\}/g, '{*}').replace(/\/+$/, '');
  const want = norm(contractPath);
  return routes.some((r) => r.method === method.toUpperCase() && norm(r.path) === want);
}
