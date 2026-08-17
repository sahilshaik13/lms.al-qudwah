/** Format API/database price for a text input (empty = free / unset). */
export function formatPriceForInput(price: number | string | null | undefined): string {
  if (price == null || price === '') return '';
  if (typeof price === 'string') {
    const trimmed = price.trim();
    if (!trimmed) return '';
    const match = trimmed.match(/^(\d+)(?:\.(\d{1,2}))?$/);
    if (!match) return trimmed;
    const [, whole, frac = ''] = match;
    return frac ? `${whole}.${frac.padEnd(2, '0')}` : whole;
  }
  const cents = Math.round(Number(price) * 100);
  return (cents / 100).toFixed(2);
}

/** Normalize API/Supabase price to a 2-decimal string or null. */
export function normalizePrice(
  price: number | string | null | undefined
): string | null {
  if (price == null || price === '') return null;
  const formatted = formatPriceForInput(price);
  return formatted || null;
}

/** Parse admin price input → null (empty) or fixed 2-decimal string for the API. */
export function parsePriceForApi(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) {
    throw new Error('Enter a valid price (e.g. 20 or 20.00), or leave empty for free');
  }
  const [, whole, frac = ''] = match;
  return `${whole}.${(frac + '00').slice(0, 2)}`;
}

/** Display price on catalog cards and detail pages. */
export function formatPriceDisplay(price: number | string | null | undefined): string | null {
  if (price == null || price === '') return null;
  return formatPriceForInput(price);
}

export function isFreePrice(price: number | string | null | undefined): boolean {
  if (price == null || price === '') return true;
  return Number(price) === 0;
}
