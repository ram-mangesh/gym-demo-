<?php

namespace App\Http\Resources\Member;

/**
 * Formats amounts in the member's own gym currency.
 *
 * currency_format() is not used here: it reads a cache key shared by all gyms,
 * so it can return another gym's symbol.
 */
trait FormatsMoney
{
    protected function money($request, $amount): array
    {
        $amount = round((float) $amount, 2);
        $currency = $request->user()->gym?->currency;

        return [
            'amount' => $amount,
            'formatted' => $currency
                ? $currency->symbol . number_format(
                    $amount,
                    $currency->decimal_places ?? 2,
                    $currency->decimal_point ?? '.',
                    $currency->thousands_separator ?? ','
                )
                : number_format($amount, 2),
        ];
    }
}
