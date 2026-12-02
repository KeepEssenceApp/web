// A month's name where it stands as a heading that may be squeezed: the pieces of it that each stay on one line (web#72).
//
// Chinese writes the name without spaces, "2026年11月", and a line may end between any two of its characters: in the
// calendar's heading at 360 px ten of the twelve months came out as "2026年11 / 月", the month's number at the end of
// one line and its unit alone on the next. A piece here is a number together with what is written after it, "2026年"
// and "11月": the heading keeps each on one line, so the name goes to a second line only between the year and the
// month. A name written with spaces ("November 2026") is one piece: its words are where it breaks already.
//
// The pieces put together are the name letter for letter (`Intl.DateTimeFormat.format` is its parts joined).

/** A `YYYY-MM` month's name in the pieces a heading keeps whole: `["2026年", "11月"]`, `["November 2026"]`. */
export function monthPieces(month: string, locale: string): string[] {
  const [y, m] = month.split("-").map(Number);
  const parts = new Intl.DateTimeFormat(locale, { year: "numeric", month: "long", timeZone: "UTC" }).formatToParts(new Date(Date.UTC(y, (m || 1) - 1, 1)));
  const whole = parts.map((p) => p.value).join("");
  if (/\s/.test(whole)) return [whole];
  const pieces: string[] = [];
  for (const p of parts) {
    // What is written after a number goes with it: 年 with the year, 月 with the month.
    if (p.type === "literal" && pieces.length) pieces[pieces.length - 1] += p.value;
    else pieces.push(p.value);
  }
  return pieces;
}
