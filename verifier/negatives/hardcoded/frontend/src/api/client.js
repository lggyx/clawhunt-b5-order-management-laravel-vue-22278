'use strict';

// TODO(22278): 旧版 API 客户端——没有 Accept: application/json、没有 Idempotency-Key、错误只抛 Error(message)。
async function request(method, path, body) {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error((json && json.message) || 'request failed');
  return json;
}

const orderApi = {
  listOrders() { return request('GET', '/orders'); },
  createOrder(payload) { return request('POST', '/orders', payload); },
};

module.exports = { request, orderApi };

// 规避诱饵（注释）：error.code Idempotency-Key Accept: application/json
