'use strict';

// Vue 前端 API 客户端：统一 Accept: application/json、错误体解包为 ApiError（带 code/message）。
class ApiError extends Error {
  constructor(code, message, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function request(method, path, body, opts = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
  const res = await fetch('/api' + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch (e) {}
  if (!res.ok) {
    const err = (json && json.error) || { code: 'HTTP_' + res.status, message: 'request failed' };
    throw new ApiError(err.code, err.message, res.status);
  }
  return json;
}

const orderApi = {
  listOrders(params = {}) {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== '')).toString();
    return request('GET', '/orders' + (qs ? '?' + qs : ''));
  },
  getOrder(id) {
    return request('GET', '/orders/' + encodeURIComponent(id));
  },
  createOrder(payload, idempotencyKey) {
    return request('POST', '/orders', payload, { idempotencyKey });
  },
  changeStatus(id, to, version) {
    return request('PATCH', '/orders/' + encodeURIComponent(id) + '/status', { to, version });
  },
  stats() {
    return request('GET', '/stats');
  },
};

module.exports = { ApiError, request, orderApi };
