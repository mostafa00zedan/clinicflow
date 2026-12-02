/*
 * ClinicFlow prototype configuration.
 * Change DEFAULT_TIMEZONE to use another clinic timezone (any IANA name, e.g. "Asia/Riyadh").
 * Staff can also change it from Settings; that value is stored with the demo data.
 */
window.CF = window.CF || {};

CF.config = {
  APP_NAME: 'ClinicFlow',
  DEFAULT_TIMEZONE: 'Africa/Cairo',
  // Locale + direction are kept in one place so Arabic/RTL can be added later.
  LOCALE: 'en-US',
  LANG: 'en',
  DIR: 'ltr',
  STORAGE_KEY: 'clinicflow.demo.v1',
  DATA_VERSION: 1,
  BOOKING_WINDOW_DAYS: 21,   // how far ahead patients can book
  MIN_LEAD_MINUTES: 30,      // no slots that start sooner than this from "now"
  TIMEZONE_OPTIONS: ['Africa/Cairo', 'Asia/Riyadh', 'Asia/Dubai', 'Europe/London', 'UTC'],
  DURATION_OPTIONS: [10, 15, 20, 30, 45, 60, 90]
};
