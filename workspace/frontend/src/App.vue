<template>
  <main>
    <h1>栖木家居 · 订单管理（旧版）</h1>
    <ul>
      <li v-for="o in orders" :key="o.id">{{ o.order_no || o.id }} - {{ o.customer }} - {{ o.status }}</li>
    </ul>
  </main>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { orderApi } from './api/client';
import { createOrdersStore } from './stores/orders';

const orders = ref([]);
onMounted(async () => {
  const store = createOrdersStore(orderApi);
  await store.loadOrders();
  orders.value = store.state.orders;
});
</script>
