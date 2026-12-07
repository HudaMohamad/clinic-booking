<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\V1\Concerns\ResolvesApiUser;
use App\Http\Controllers\Controller;
use App\Services\ClinicDomainService;
use App\Services\ClinicExtendedService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CatalogController extends Controller
{
    use ResolvesApiUser;

    public function show(Request $request, ClinicDomainService $domain): JsonResponse
    {
        return response()->json(['data' => $domain->catalog($this->apiUser($request))]);
    }

    public function storeService(Request $request, ClinicExtendedService $extended): JsonResponse
    {
        $validated = $request->validate([
            'id' => ['nullable', 'string'],
            'code' => ['required', 'string'],
            'nameAr' => ['required', 'string'],
            'nameEn' => ['required', 'string'],
            'categoryId' => ['nullable', 'string'],
            'descriptionAr' => ['nullable', 'string'],
            'descriptionEn' => ['nullable', 'string'],
            'priceMinor' => ['nullable', 'integer'],
            'durationMin' => ['nullable', 'integer'],
            'online' => ['boolean'],
            'requiresApproval' => ['boolean'],
            'active' => ['boolean'],
        ]);
        $data = $extended->saveService($this->apiUser($request), $validated);

        return response()->json(['data' => $data], empty($validated['id']) ? 201 : 200);
    }

    public function storeCategory(Request $request, ClinicExtendedService $extended): JsonResponse
    {
        $validated = $request->validate([
            'id' => ['nullable', 'string'],
            'nameAr' => ['required', 'string'],
            'nameEn' => ['required', 'string'],
            'sort' => ['nullable', 'integer'],
            'active' => ['boolean'],
        ]);
        $data = $extended->saveCategory($this->apiUser($request), $validated);

        return response()->json(['data' => $data], empty($validated['id']) ? 201 : 200);
    }

    public function storePackage(Request $request, ClinicExtendedService $extended): JsonResponse
    {
        $validated = $request->validate(['package' => ['required', 'array']]);
        $extended->savePackage($this->apiUser($request), $validated['package']);

        return response()->json(['ok' => true]);
    }

    public function storeDiscount(Request $request, ClinicExtendedService $extended): JsonResponse
    {
        $validated = $request->validate(['discount' => ['required', 'array']]);
        $extended->saveDiscount($this->apiUser($request), $validated['discount']);

        return response()->json(['ok' => true]);
    }
}