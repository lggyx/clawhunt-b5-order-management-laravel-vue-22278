<?php

namespace App\Support;

class ErrorCode
{
    public const VALIDATION_ERROR = 'VALIDATION_ERROR';
    public const INVALID_PARAMS = 'INVALID_PARAMS';
    public const INVALID_TRANSITION = 'INVALID_TRANSITION';
    public const NOT_FOUND = 'NOT_FOUND';
    public const VERSION_CONFLICT = 'VERSION_CONFLICT';
    public const IDEMPOTENCY_CONFLICT = 'IDEMPOTENCY_CONFLICT';
    public const INTERNAL_ERROR = 'INTERNAL_ERROR';
}
