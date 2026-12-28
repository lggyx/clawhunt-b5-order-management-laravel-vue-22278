<?php

use App\Http\Controllers\OrderController;
use Illuminate\Support\Facades\Route;

// 栖木家居 · 订单管理 API 路由（契约见 task.md）
Route::get('/health', [OrderController::class, 'health']);
Route::get('/orders', [OrderController::class, 'index']);
Route::post('/orders', [OrderController::class, 'store']);
Route::get('/orders/{id}', [OrderController::class, 'show']);
Route::patch('/orders/{id}/status', [OrderController::class, 'changeStatus']);
Route::get('/stats', [OrderController::class, 'stats']);
