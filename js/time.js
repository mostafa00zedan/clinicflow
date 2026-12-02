/*
 * Date/time helpers.
 * Appointments are stored as clinic-local wall-clock values: date "YYYY-MM-DD" and time "HH:MM".
 * "Now" is always computed in the clinic timezone, so the browser's own timezone never matters.
 */
(function () {
  const pad = (n) => String(n).padStart(2, '0');

  function nowParts(tz) {
    const f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    });
    const p = {};
    f.formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
    return { date: `${p.year}-${p.month}-${p.day}`, minutes: (Number(p.hour) % 24) * 60 + Number(p.minute) };
  }

  function toMin(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  }

  function toHHMM(min) {
    return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
  }

  function utcNoon(date) {
    return new Date(`${date}T12:00:00Z`);
  }

  function addDays(date, n) {
    const d = utcNoon(date);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }

  // 0 = Sunday ... 6 = Saturday
  function weekday(date) {
    return utcNoon(date).getUTCDay();
  }

  function fmtDate(date, opts) {
    return new Intl.DateTimeFormat(CF.config.LOCALE, Object.assign(
      { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }, opts || {}
    )).format(utcNoon(date));
  }

  function fmtDateLong(date) {
    return fmtDate(date, { weekday: 'long', year: 'numeric', month: 'long' });
  }

  function fmtTime(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    return new Intl.DateTimeFormat(CF.config.LOCALE, { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' })
      .format(new Date(Date.UTC(2000, 0, 1, h, m)));
  }

  function fmtWeekdayName(dow, style) {
    // 2023-01-01 was a Sunday
    return new Intl.DateTimeFormat(CF.config.LOCALE, { timeZone: 'UTC', weekday: style || 'long' })
      .format(new Date(Date.UTC(2023, 0, 1 + dow, 12)));
  }

  function fmtInstant(iso, tz) {
    return new Intl.DateTimeFormat(CF.config.LOCALE, {
      timeZone: tz, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit'
    }).format(new Date(iso));
  }

  // Sortable key for clinic-local date + time
  function key(date, time) {
    return `${date}T${time}`;
  }

  CF.time = { pad, nowParts, toMin, toHHMM, addDays, weekday, fmtDate, fmtDateLong, fmtTime, fmtWeekdayName, fmtInstant, key };
})();
