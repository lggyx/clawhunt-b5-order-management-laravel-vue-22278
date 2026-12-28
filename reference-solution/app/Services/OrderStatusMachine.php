<?php

namespace App\Services;

class OrderStatusMachine
{
    public const STATUSES = ['pending', 'paid', 'shipped', 'completed', 'cancelled'];

    public const TRANSITIONS = [
        'pending' => ['paid', 'cancelled'],
        'paid' => ['shipped', 'cancelled'],
        'shipped' => ['completed'],
        'completed' => [],
        'cancelled' => [],
    ];

    public function canTransition(string $from, string $to): bool
    {
        return in_array($to, self::TRANSITIONS[$from] ?? [], true);
    }
}
