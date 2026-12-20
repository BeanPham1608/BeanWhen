export type Settings = {
  title: string;
  date: string;
  start: number;
  end: number;
  duration: number;
  zone: string;
};
export type Guest = { name: string; slots: number[] };
export type Board = Settings & {
  guests: Guest[];
  id: string;
  agendaCount?: number;
};
export type AgendaItem = { id: string; text: string; author: string };
export const maxTopicLength = 240;
export const maxTopics = 250;
export const leaseMs = 90_000;
export const time = (n: number) =>
  (Math.floor(n / 2) % 12 || 12) +
  (n % 2 ? ":30" : ":00") +
  (n % 48 < 24 ? " am" : " pm");
export function day(date: string, i: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + i);
  return d;
}
export function valid(s: Settings) {
  return (
    typeof s.title === "string" &&
    s.title.trim().length > 0 &&
    s.title.length <= 80 &&
    /^\d{4}-\d\d-\d\d$/.test(s.date) &&
    isFinite(+day(s.date, 0)) &&
    day(s.date, 0).toISOString().startsWith(s.date) &&
    [s.start, s.end, s.duration].every(Number.isInteger) &&
    s.start >= 0 &&
    s.end <= 48 &&
    s.duration >= 1 &&
    s.duration <= 4 &&
    s.start + s.duration <= s.end
  );
}
export function analyse(b: Board) {
  const sets = b.guests.map((g) => new Set(g.slots));
  const counts = Array(336).fill(0) as number[];
  let best = -1,
    score = 0;
  for (let d = 0; d < 7; d++)
    for (let t = b.start; t < b.end; t++) {
      const i = d * 48 + t;
      counts[i] = sets.filter((s) => s.has(i)).length;
      if (t + b.duration > b.end) continue;
      const n = sets.filter((s) => {
        for (let k = 0; k < b.duration; k++) if (!s.has(i + k)) return false;
        return true;
      }).length;
      if (n > score) {
        score = n;
        best = i;
      }
    }
  return { counts, best, score };
}
