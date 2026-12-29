export function money(amount: number): string {
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Whole dollars, for headlines and charts. */
export function dollars(amount: number): string {
  return `$${Math.round(amount).toLocaleString('en-US')}`;
}

export function round(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export function total(amounts: number[]): number {
  return round(amounts.reduce((sum, n) => sum + n, 0));
}

export function count(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
}
