const PORT = Number(process.env.PORT) || 5000;
const HOST = process.env.HOST || '0.0.0.0';

const ADMIN_CONFIG = {
  allowedEmail: (process.env.ADMIN_EMAIL || 'freshkartranchi@gmail.com').trim().toLowerCase()
};

const IST_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

const IST_HOUR_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  hourCycle: 'h23'
});

function getTodayISTDateString(referenceDate = new Date()) {
  const date = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  return IST_DATE_FORMATTER.format(date);
}

function getCurrentISTHour(referenceDate = new Date()) {
  const date = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const hourPart = IST_HOUR_FORMATTER.formatToParts(date).find(part => part.type === 'hour');
  return Number(hourPart ? hourPart.value : IST_HOUR_FORMATTER.format(date));
}

function isSlotPastCutoff(deliveryDate, cutoffHour, referenceDate = new Date()) {
  if (cutoffHour === null || cutoffHour === undefined || typeof cutoffHour === 'boolean' || String(cutoffHour).trim() === '') {
    return false;
  }
  const numericCutoff = Number(cutoffHour);
  if (!Number.isFinite(numericCutoff)) {
    return false;
  }
  return deliveryDate === getTodayISTDateString(referenceDate) && getCurrentISTHour(referenceDate) >= numericCutoff;
}

module.exports = {
  PORT,
  HOST,
  ADMIN_CONFIG,
  getTodayISTDateString,
  getCurrentISTHour,
  isSlotPastCutoff
};
