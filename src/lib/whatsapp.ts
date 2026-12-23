export function buildWhatsAppEnquiryUrl(
  contactPhone?: string | null,
  message = 'Hello! I would like to know the pricing for MNPROJECTS LOYALTY for my business.',
): string | null {
  const digits = (contactPhone ?? '').replace(/\D/g, '');
  if (digits.length < 10) return null;
  const intlDigits = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${intlDigits}?text=${encodeURIComponent(message)}`;
}
