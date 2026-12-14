<?php

namespace App\Modules\Pricing\Requests;

use Illuminate\Foundation\Http\FormRequest;

class CreatePriceRevisionRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    public function rules(): array
    {
        return ['currency' => ($this->isMethod('PATCH') ? 'sometimes' : 'required').'|in:USD,CAD', 'proposed_amount' => ['required', 'string', 'regex:/^\d{1,8}(\.\d{1,2})?$/D'], 'compare_at_amount' => ['nullable', 'string', 'regex:/^\d{1,8}(\.\d{1,2})?$/D'], 'reason' => 'required|string|min:5|max:2000', 'version' => 'required|integer|min:0', 'effective_at' => ['nullable', 'date', 'regex:/(?:Z|[+-]\d{2}:\d{2})$/'], 'change_source' => 'sometimes|in:web,mobile'];
    }
}
