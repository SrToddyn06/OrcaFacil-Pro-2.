/** Data de hoje no fuso do celular (AAAA-MM-DD). toISOString() usa UTC e, no Brasil, depois das 21h já virava o dia seguinte. */
export function localDateISO(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
