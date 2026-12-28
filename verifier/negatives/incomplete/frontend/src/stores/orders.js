'use strict';

// TODO(22278): 旧版 store——无 loading/error 状态机、无 setPage/changeStatus、无错误码映射。
function createOrdersStore(api) {
  const state = { orders: [] };
  async function loadOrders() {
    const res = await api.listOrders();
    state.orders = Array.isArray(res) ? res : res.items || [];
    return res;
  }
  return { state, loadOrders };
}

module.exports = { createOrdersStore };
