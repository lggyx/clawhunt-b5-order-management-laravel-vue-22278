<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Support\ErrorCode;

class OrderService
{
    public const STATUSES = ['pending', 'paid', 'shipped', 'completed', 'cancelled'];

    private array $orders;
    private array $idempotency = [];
    private int $seq;

    public function __construct(array $seedOrders)
    {
        $this->orders = $seedOrders;
        $this->seq = count($seedOrders);
    }

    public function paginate(array $query): array
    {
        $status = $query['status'] ?? 'all';
        if ($status !== 'all' && !in_array($status, self::STATUSES, true)) {
            throw new ApiException(ErrorCode::INVALID_PARAMS, 'status 取值非法', 422);
        }
        $page = $this->intParam($query['page'] ?? null, 'page', 1, 1, 1000000);
        $pageSize = $this->intParam($query['page_size'] ?? null, 'page_size', config('orders.default_page_size', 10), 1, config('orders.max_page_size', 50));
        $q = isset($query['q']) ? (string) $query['q'] : '';
        $filtered = array_values(array_filter($this->orders, function ($o) use ($status, $q) {
            if ($status !== 'all' && $o['status'] !== $status) {
                return false;
            }
            if ($q !== '' && stripos($o['order_no'], $q) === false && stripos($o['customer'], $q) === false) {
                return false;
            }
            return true;
        }));
        usort($filtered, fn ($a, $b) => [$b['created_at'], $b['id']] <=> [$a['created_at'], $a['id']]);
        $total = count($filtered);
        $totalPages = $total === 0 ? 0 : (int) ceil($total / $pageSize);
        return [
            'items' => array_slice($filtered, ($page - 1) * $pageSize, $pageSize),
            'page' => $page,
            'page_size' => $pageSize,
            'total' => $total,
            'total_pages' => $totalPages,
        ];
    }

    public function find(string $id): array
    {
        foreach ($this->orders as $o) {
            if ($o['id'] === $id) {
                return $o;
            }
        }
        throw new ApiException(ErrorCode::NOT_FOUND, '订单不存在', 404);
    }

    public function create(array $data, ?string $idempotencyKey): array
    {
        if ($idempotencyKey !== null && isset($this->idempotency[$idempotencyKey])) {
            return $this->find($this->idempotency[$idempotencyKey]);
        }
        $total = 0;
        foreach ($data['items'] as $item) {
            $total += $item['qty'] * $item['unit_price'];
        }
        $this->seq += 1;
        $no = 'ORD-2026-' . str_pad((string) $this->seq, 4, '0', STR_PAD_LEFT);
        $now = gmdate('Y-m-d\TH:i:s\Z');
        $order = [
            'id' => $no,
            'order_no' => $no,
            'customer' => $data['customer'],
            'items' => $data['items'],
            'total_cents' => $total,
            'status' => 'pending',
            'note' => $data['note'] ?? '',
            'version' => 1,
            'created_at' => $now,
            'updated_at' => $now,
        ];
        $this->orders[] = $order;
        if ($idempotencyKey !== null) {
            $this->idempotency[$idempotencyKey] = $order['id'];
        }
        return $order;
    }

    public function changeStatus(string $id, string $to, int $version): array
    {
        $machine = new OrderStatusMachine();
        foreach ($this->orders as $i => $o) {
            if ($o['id'] !== $id) {
                continue;
            }
            if ($o['version'] !== $version) {
                throw new ApiException(ErrorCode::VERSION_CONFLICT, 'version 不匹配，请刷新后重试', 409);
            }
            if (!in_array($to, self::STATUSES, true)) {
                throw new ApiException(ErrorCode::VALIDATION_ERROR, 'to 取值非法', 422);
            }
            if (!in_array($to, OrderStatusMachine::TRANSITIONS[$o['status']] ?? [], true)) {
                throw new ApiException(ErrorCode::INVALID_TRANSITION, '非法的状态流转', 422);
            }
            $this->orders[$i]['status'] = $to;
            $this->orders[$i]['version'] = $o['version'] + 1;
            $this->orders[$i]['updated_at'] = gmdate('Y-m-d\TH:i:s\Z');
            return $this->orders[$i];
        }
        throw new ApiException(ErrorCode::NOT_FOUND, '订单不存在', 404);
    }

    public function stats(): array
    {
        $byStatus = array_fill_keys(self::STATUSES, 0);
        $revenue = 0;
        foreach ($this->orders as $o) {
            $byStatus[$o['status']] += 1;
            if (in_array($o['status'], ['paid', 'shipped', 'completed'], true)) {
                $revenue += $o['total_cents'];
            }
        }
        return ['total' => count($this->orders), 'by_status' => $byStatus, 'revenue_cents' => $revenue];
    }

    private function intParam($raw, string $name, int $default, int $min, int $max): int
    {
        if ($raw === null || $raw === '') {
            return $default;
        }
        $s = (string) $raw;
        if (!preg_match('/^\d+$/', $s)) {
            throw new ApiException(ErrorCode::INVALID_PARAMS, $name . ' 必须为整数', 422);
        }
        $n = (int) $s;
        if ($n < $min || $n > $max) {
            throw new ApiException(ErrorCode::INVALID_PARAMS, $name . ' 超出允许范围', 422);
        }
        return $n;
    }
}
