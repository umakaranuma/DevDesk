/**
 * Sri Lankan public holidays. The government gazettes them year by year and most follow the
 * lunar calendar, so they cannot be calculated: add each new year's list here.
 *
 * Compiled on 30 December 2026 from publicholidays.lk, lankantax.com and induwara.lk (2026) and
 * publicholidays.lk, calendar.webtech360.com and wincore.lk (2027). The Central Bank and gazette
 * pages could not be read. Islamic holidays can move by a day with the moon sighting.
 */
export const HOLIDAYS: Record<string, string> = {
  "2026-01-03": "Duruthu Poya",
  "2026-01-15": "Tamil Thai Pongal",
  "2026-02-01": "Navam Poya",
  "2026-02-04": "National Day",
  "2026-02-15": "Maha Sivarathri",
  "2026-03-02": "Medin Poya",
  "2026-03-21": "Id-ul-Fitr",
  "2026-04-01": "Bak Poya",
  "2026-04-03": "Good Friday",
  "2026-04-13": "Day before New Year",
  "2026-04-14": "Sinhala & Tamil New Year",
  "2026-05-01": "Vesak Poya · May Day",
  "2026-05-02": "Day after Vesak",
  "2026-05-28": "Id-ul-Alha",
  "2026-05-30": "Adhi Poson Poya",
  "2026-06-29": "Poson Poya",
  "2026-07-29": "Esala Poya",
  "2026-08-26": "Milad-un-Nabi",
  "2026-08-27": "Nikini Poya",
  "2026-09-26": "Binara Poya",
  "2026-10-25": "Vap Poya",
  "2026-11-08": "Deepavali",
  "2026-11-24": "Il Poya",
  "2026-12-23": "Unduvap Poya",
  "2026-12-25": "Christmas",

  "2027-01-15": "Tamil Thai Pongal",
  "2027-01-22": "Duruthu Poya",
  "2027-02-04": "National Day",
  "2027-02-20": "Navam Poya",
  "2027-03-06": "Maha Sivarathri",
  "2027-03-10": "Id-ul-Fitr",
  "2027-03-22": "Medin Poya",
  "2027-03-26": "Good Friday",
  "2027-04-13": "Day before New Year",
  "2027-04-14": "Sinhala & Tamil New Year",
  "2027-04-20": "Bak Poya",
  "2027-05-01": "May Day",
  "2027-05-17": "Id-ul-Alha",
  "2027-05-19": "Vesak Poya",
  "2027-05-20": "Day after Vesak",
  "2027-06-18": "Poson Poya",
  "2027-07-18": "Esala Poya",
  "2027-08-15": "Milad-un-Nabi",
  "2027-08-16": "Nikini Poya",
  "2027-09-15": "Binara Poya",
  "2027-10-15": "Vap Poya",
  "2027-10-28": "Deepavali",
  "2027-11-13": "Il Poya",
  "2027-12-13": "Unduvap Poya",
  "2027-12-25": "Christmas",
};

/**
 * The statutory mercantile holidays: eight a year. 2026 from lankantax.com and induwara.lk; 2027 from
 * wincore.lk, citing the Central Bank list.
 */
export const MERCANTILE = new Set([
  "2026-01-15", "2026-02-04", "2026-04-13", "2026-04-14", "2026-05-01", "2026-05-02", "2026-08-26", "2026-12-25",
  "2027-01-15", "2027-02-04", "2027-04-13", "2027-04-14", "2027-05-01", "2027-05-20", "2027-08-15", "2027-12-25",
]);

export const hasHolidaysFor = (date: string) => Object.keys(HOLIDAYS).some((d) => d.startsWith(date.slice(0, 4)));

/** "public" is a bank or public holiday that shop and office staff work on. */
export type DayKind = "mercantile" | "poya" | "weekend" | "public";

export interface DayInfo {
  kind: DayKind;
  label: string;
  /** A rest day: a mercantile holiday, a Poya day or a day outside the working week. */
  leave: boolean;
}

/** Shop and office staff are off on mercantile holidays and on every Full Moon Poya day. */
export const isRestHoliday = (date: string) => MERCANTILE.has(date) || !!HOLIDAYS[date]?.includes("Poya");

/**
 * What is special about a date, or null for an ordinary working day. Only a label: nothing is ever
 * blocked, work can be planned and recorded on any date.
 */
export function dayInfo(date: string, workingDays: number[]): DayInfo | null {
  const holiday = HOLIDAYS[date];
  if (isRestHoliday(date)) return { kind: MERCANTILE.has(date) ? "mercantile" : "poya", label: holiday, leave: true };
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  if (!workingDays.includes(day)) return { kind: "weekend", label: holiday ?? (day === 0 ? "Sunday" : "Day off"), leave: true };
  return holiday ? { kind: "public", label: holiday, leave: false } : null;
}
