<?php

namespace App\Http\Controllers;

use App\Exceptions\ApiException;
use App\Http\Requests\StoreOrderRequest;
use App\Services\OrderService;
use App\Support\ErrorCode;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class OrderController extends Controller
{
    public function __construct(private readonly OrderService $orders)
    {
    }

    public function health(): JsonResponse
    {
        return response()->json(['status' => 'ok', 'version' => '1.0.0']);
    }

    public function index(Request $request): JsonResponse
    {
        return response()->json($this->orders->paginate($request->query()));
    }

    public function show(string $id): JsonResponse
    {
        return response()->json(['item' => $this->orders->find($id)]);
    }

    public function store(StoreOrderRequest $request): JsonResponse
    {
        $key = $request->header('Idempotency-Key');
        $order = $this->orders->create($request->validated(), $key ?: null);
        return response()->json(['item' => $order], 201);
    }

    public function changeStatus(Request $request, string $id): JsonResponse
    {
        $data = $request->validate([
            'to' => ['required', 'string'],
            'version' => ['required', 'integer'],
        ]);
        return response()->json(['item' => $this->orders->changeStatus($id, $data['to'], (int) $data['version'])]);
    }

    public function stats(): JsonResponse
    {
        return response()->json($this->orders->stats());
    }
}
