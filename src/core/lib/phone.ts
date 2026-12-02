/**
 * Ramène un numéro sénégalais saisi n'importe comment aux 9 chiffres locaux (format enregistré en base
 * pour les agents et admins terrain). Tolère : +221 77 123 45 67 · 00221771234567 · 221-77-123-45-67 ·
 * 77.123.45.67 · indicatif tapé deux fois · 0 devant (0771234567).
 */
export function toLocalSenegalPhone(phone: unknown): string {
  let digits = String(phone ?? '').replace(/\D/g, '');
  for (let i = 0; i < 3 && digits.length > 9; i++) {
    if (digits.startsWith('00221')) digits = digits.substring(5);
    else if (digits.startsWith('221')) digits = digits.substring(3);
    else break;
  }
  if (digits.length === 10 && digits.startsWith('0')) digits = digits.substring(1);
  return digits;
}
