// All inputs represent instants. Never interpret a timestamp in the browser's local zone.
type Clock = {
  zone: string;
  personalZone?: string;
  locale?: string;
  dateFormat?: string;
};

export function settingsTime(clock: Clock, scope: "personal" | "workspace") {
  const timeZone =
    scope === "personal" && clock.personalZone
      ? clock.personalZone
      : clock.zone;
  const formatter = new Intl.DateTimeFormat(
    clock.locale === "Hindi" ? "hi-IN" : "en-GB",
    {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    },
  );
  return (instant: string) => {
    if (!/(Z|[+-]\d\d:\d\d)$/.test(instant)) return "—";
    const value = Date.parse(instant);
    if (!Number.isFinite(value)) return "—";
    const { day, month, year, hour, minute, second } = Object.fromEntries(
      formatter.formatToParts(value).map(({ type, value }) => [type, value]),
    );
    const date =
      clock.dateFormat === "YYYY-MM-DD"
        ? [year, month, day].join("-")
        : (clock.dateFormat === "MM/DD/YYYY"
            ? [month, day, year]
            : [day, month, year]
          ).join("/");
    return date + " · " + [hour, minute, second].join(":");
  };
}
