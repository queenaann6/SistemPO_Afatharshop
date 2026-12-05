/**
 * Format numeric value for UI display as Indonesian Rupiah ("Rp 100.000").
 * Always guards against null, undefined, NaN, Infinity, or empty values by rendering "Rp 0".
 * For display only; never send formatted strings to backend/API payloads.
 */
export function formatRupiah(value) {
  if (value === null || value === undefined || typeof value === 'boolean') {
    return 'Rp 0';
  }
  const numVal =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
        ? value.trim() === ''
          ? 0
          : Number(value)
        : Number(value);

  if (!Number.isFinite(numVal)) {
    return 'Rp 0';
  }

  const rounded = Math.round(numVal);
  if (rounded < 0) {
    return `-Rp ${Math.abs(rounded).toLocaleString('id-ID')}`;
  }
  return `Rp ${rounded.toLocaleString('id-ID')}`;
}
