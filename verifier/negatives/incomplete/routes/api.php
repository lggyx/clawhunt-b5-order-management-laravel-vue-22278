<?php

use App\Http\Controllers\OrderController;
use Illuminate\Support\Facades\Route;

// TODO(22278): 旧版只有列表与建单两条路由，缺 health / 详情 / 状态流转 / stats。
Route::get('/orders', [OrderController::class, 'index']);
Route::post('/orders', [OrderController::class, 'store']);
