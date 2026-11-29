// Pembantu tampilan yang dipakai banyak halaman.

// Inisial dari nama (maksimal dua huruf), mis. "Rina Wulandari" -> "RW".
export function inisialDari(nama, cadangan = 'U') {
  return String(nama || cadangan)
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase();
}
