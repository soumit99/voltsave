const inrFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

const inrPreciseFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function formatCurrency(amount: number, symbol = '₹', decimals = false): string {
  const abs = Math.abs(amount);
  const formatted = decimals ? inrPreciseFormatter.format(abs) : inrFormatter.format(Math.round(abs));
  return amount < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

export function formatDistance(km: number): string {
  if (km >= 1000) {
    return `${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(km)} km`;
  }
  return `${numFormatter.format(km)} km`;
}

export function formatLitres(litres: number): string {
  return `${new Intl.NumberFormat('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(litres)} L`;
}

export function formatDisplayDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatShortTime(timeStr: string): string {
  const m = timeStr.match(/^(\d{2}):(\d{2})/);
  if (!m) return timeStr;
  const h = Number(m[1]);
  const min = m[2];
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${min} ${suffix}`;
}

/** Extracts a concise locality label from a verbose Suzuki Connect address string */
export function shortenLocation(raw: string): string {
  if (!raw) return 'Unknown';
  const beforePin = raw.split(/\.\s*\d+\s*m\s+from/i)[0] ?? raw;
  const parts = beforePin
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return 'Unknown';
  if (parts.length <= 2) return parts.join(', ');
  // Pick locality + city (drop "Goa"/"India" suffix if redundant)
  const filtered = parts.filter((p) => !/^(goa|india|karnataka|maharashtra)$/i.test(p));
  if (filtered.length >= 2) {
    return `${filtered[filtered.length - 2]}, ${filtered[filtered.length - 1]}`;
  }
  return parts[parts.length - 2] || parts[0];
}
