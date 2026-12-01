// Search text without Vietnamese marks: "tan cong" finds "Tấn công", "dao" finds "Đao". Chinese passes through.
export const fold = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

// Every word of the query appears somewhere in the option's text (name VI, name CN, id…).
export function matches(haystack: string, query: string) {
  const text = fold(haystack);
  return fold(query).split(/\s+/).filter(Boolean).every((word) => text.includes(word));
}
