<?php

namespace App\Services;

// TODO(22278): 旧版服务——全量列表、建单不计算 total_cents/不生成 order_no、无状态机、无幂等、无统计。
class OrderService
{
    private array $orders;

    public function __construct(array $seedOrders)
    {
        $this->orders = $seedOrders;
    }

    public function all(): array
    {
        return $this->orders;
    }

    public function create(array $data): array
    {
        $order = [
            'id' => 'ORD-2026-' . (count($this->orders) + 1),
            'order_no' => '',
            'customer' => $data['customer'] ?? '',
            'items' => $data['items'] ?? [],
            'total_cents' => 0,
            'status' => 'pending',
            'note' => $data['note'] ?? '',
            'version' => 1,
            'created_at' => date('c'),
            'updated_at' => date('c'),
        ];
        $this->orders[] = $order;
        return $order;
    }
}
