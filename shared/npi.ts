/**
 * NPI check-digit validation (Luhn over the 80840 prefix + first 9 digits),
 * as defined by CMS for the National Provider Identifier.
 */
export function isValidNpi(npi: string): boolean {
  if (!/^\d{10}$/.test(npi)) return false;
  const digits = ('80840' + npi.slice(0, 9)).split('').map(Number);
  let sum = 0;
  let double = true;
  for (let i = digits.length - 1; i >= 0; i--) {
    let x = digits[i];
    if (double) {
      x *= 2;
      if (x > 9) x -= 9;
    }
    sum += x;
    double = !double;
  }
  return (10 - (sum % 10)) % 10 === Number(npi[9]);
}
