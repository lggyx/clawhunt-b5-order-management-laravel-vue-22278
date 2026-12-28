<template>
  <section class="order-list">
    <div v-if="store.state.error" class="error">错误：{{ store.state.error }}</div>
    <table>
      <thead><tr><th>订单号</th><th>客户</th><th>金额</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>
        <tr v-for="o in store.state.orders" :key="o.id">
          <td>{{ o.order_no }}</td>
          <td>{{ o.customer }}</td>
          <td>{{ (o.total_cents / 100).toFixed(2) }}</td>
          <td>{{ o.status }}</td>
          <td><button @click="pay(o)">标记已支付</button></td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<script setup>
import { onMounted } from 'vue';
import { orderApi } from '../api/client';
import { createOrdersStore } from '../stores/orders';

const store = createOrdersStore(orderApi);
onMounted(() => store.loadOrders());
async function pay(o) {
  await store.changeStatus(o.id, 'paid', o.version);
}
</script>
