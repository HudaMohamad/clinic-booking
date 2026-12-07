<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\V1\Concerns\ResolvesApiUser;
use App\Http\Controllers\Controller;
use App\Services\ClinicExtendedService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TemplateController extends Controller
{
    use ResolvesApiUser;

    public function index(Request $request, ClinicExtendedService $extended): JsonResponse
    {
        return response()->json(['data' => $extended->listTemplates($this->apiUser($request))]);
    }

    public function store(Request $request, ClinicExtendedService $extended): JsonResponse
    {
        $validated = $request->validate([
            'code' => ['required', 'string'],
            'language' => ['required', 'in:ar,en'],
            'subject' => ['required', 'string'],
            'body' => ['required', 'string'],
            'channel' => ['nullable', 'string'],
        ]);
        $data = $extended->saveTemplate($this->apiUser($request), $validated);

        return response()->json(['data' => $data]);
    }
}