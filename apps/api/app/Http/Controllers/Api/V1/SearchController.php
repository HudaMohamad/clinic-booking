<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\V1\Concerns\ResolvesApiUser;
use App\Http\Controllers\Controller;
use App\Services\ClinicDomainService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SearchController extends Controller
{
    use ResolvesApiUser;

    public function patients(Request $request, ClinicDomainService $domain): JsonResponse
    {
        $query = (string) $request->query('q', '');

        return response()->json(['data' => $domain->searchPatients($this->apiUser($request), $query)]);
    }
}