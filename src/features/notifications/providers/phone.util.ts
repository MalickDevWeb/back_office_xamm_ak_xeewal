/**
 * Normalise un numéro de téléphone au format international (sans « + »), Sénégal par défaut.
 * Ex. : « 77 123 45 67 », « 771234567 », « +221771234567 », « 00221771234567 » → « 221771234567 »
 */
export function toInternationalDigits(phone: string, defaultCountryCode = '221'): string {
  let digits = String(phone || '').replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  else if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.length === 9) digits = defaultCountryCode + digits; // numéro sénégalais local
  return digits.replace(/\D/g, '');
}

/** Format E.164 avec « + » : « +221771234567 » */
export function toE164(phone: string, defaultCountryCode = '221'): string {
  return '+' + toInternationalDigits(phone, defaultCountryCode);
}
