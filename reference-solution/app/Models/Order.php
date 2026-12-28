<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Order extends Model
{
    protected $table = 'orders';

    protected $fillable = [
        'order_no', 'customer', 'items', 'total_cents', 'status', 'note', 'version',
    ];

    protected $casts = [
        'items' => 'array',
        'total_cents' => 'integer',
        'version' => 'integer',
    ];
}
