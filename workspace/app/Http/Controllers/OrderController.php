<?php

namespace App\Http\Controllers;

use App\Services\OrderService;
use Illuminate\Http\Request;

// TODO(22278): 旧版控制器——无输入校验（无 StoreOrderRequest）、无统一错误体、无状态流转与统计端点。
class OrderController extends Controller
{
    public function __construct(private readonly OrderService $orders)
    {
    }

    public function index(Request $request)
    {
        // TODO(22278): 无分页、无 status/q 过滤，直接返回全量数组。
        return response()->json($this->orders->all());
    }

    public function store(Request $request)
    {
        // TODO(22278): 无校验、无金额计算、无幂等键。
        return response()->json($this->orders->create($request->all()), 201);
    }
}
