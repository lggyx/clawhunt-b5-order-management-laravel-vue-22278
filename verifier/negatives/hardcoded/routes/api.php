<?php

use App\Http\Controllers\OrderController;
use Illuminate\Support\Facades\Route;

// TODO(22278): 旧版只有列表与建单两条路由，缺 health / 详情 / 状态流转 / stats。
Route::get('/orders', [OrderController::class, 'index']);
Route::post('/orders', [OrderController::class, 'store']);

// 规避诱饵（全部注释）：Route::get('/health', ...); Route::get('/orders/{id}', ...);
// Route::patch('/orders/{id}/status', ...); Route::get('/stats', ...);
// 只写注释不写真实路由——解析器剥离注释后仍然解析不到。
