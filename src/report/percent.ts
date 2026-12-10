const wholePercent = new Intl.NumberFormat("en-US", { useGrouping: false, maximumFractionDigits: 0 });
const tenthsPercent = new Intl.NumberFormat("en-US", { useGrouping: false, maximumFractionDigits: 1 });

/** Percentage displayed by both report formats; null means there is no sample. */
export function roundedPercent(part: number, total: number): number | null {
  if (total === 0) return null;
  const value = (100 * part) / total;
  return Number((value < 10 ? tenthsPercent : wholePercent).format(value));
}
