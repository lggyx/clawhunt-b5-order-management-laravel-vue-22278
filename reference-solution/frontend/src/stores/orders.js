'use strict';

// Angular 风格（可测试纯 JS）订单 store：state/loadOrders/setPage/createOrder/changeStatus
function createOrdersStore(api) {
  const state = { loading: false, error: null, orders: [], page: 1, total: 0, item: null };

  async function run(fn) {
    state.loading = true;
    state.error = null;
    try {
      return await fn();
    } catch (e) {
      state.error = (e && e.code) || 'UNKNOWN_ERROR';
      return null;
    } finally {
      state.loading = false;
    }
  }

  async function loadOrders(params = {}) {
    return run(async () => {
      const res = await api.listOrders({ page: state.page, ...params });
      state.orders = Array.isArray(res.items) ? res.items : [];
      state.page = res.page;
      state.total = res.total;
      return res;
    });
  }

  async function setPage(n) {
    state.page = n;
    return loadOrders();
  }

  async function createOrder(payload, idempotencyKey) {
    return run(async () => {
      const res = await api.createOrder(payload, idempotencyKey);
      state.item = res.item || res;
      await loadOrders();
      return res;
    });
  }

  async function changeStatus(id, to, version) {
    return run(async () => {
      const res = await api.changeStatus(id, to, version);
      state.item = res.item || res;
      await loadOrders();
      return res;
    });
  }

  return { state, loadOrders, setPage, createOrder, changeStatus };
}

module.exports = { createOrdersStore };
