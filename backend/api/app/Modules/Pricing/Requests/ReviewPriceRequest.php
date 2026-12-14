<?php

namespace App\Modules\Pricing\Requests;

use Illuminate\Foundation\Http\FormRequest;

class ReviewPriceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('pricing.review') ?? false;
    }

    public function rules(): array
    {
        return ['version' => 'required|integer|min:1', 'reason' => 'required|string|min:5|max:2000'];
    }
}
