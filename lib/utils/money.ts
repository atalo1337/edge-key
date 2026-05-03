export function formatCents(value: number) {
  return (value / 100).toFixed(2);
}

export function formatCryptoMicros(value: number) {
  return (value / 1_000_000).toFixed(6);
}
