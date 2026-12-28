<template>
  <form @submit.prevent="submit">
    <input v-model="customer" placeholder="客户名称" />
    <input v-model.number="qty" type="number" min="1" placeholder="数量" />
    <input v-model.number="unitPrice" type="number" min="1" placeholder="单价（分）" />
    <button type="submit">提交订单</button>
    <p v-if="store.state.error">错误：{{ store.state.error }}</p>
  </form>
</template>

<script setup>
import { ref } from 'vue';
import { orderApi } from '../api/client';
import { createOrdersStore } from '../stores/orders';

const store = createOrdersStore(orderApi);
const customer = ref('');
const qty = ref(1);
const unitPrice = ref(100);
let keySeq = 0;
async function submit() {
  const key = 'ui-' + Date.now() + '-' + (keySeq += 1);
  await store.createOrder({ customer: customer.value, items: [{ sku: 'SKU-101', qty: qty.value, unit_price: unitPrice.value }] }, key);
}
</script>
