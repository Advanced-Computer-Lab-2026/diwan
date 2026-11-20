const offsetFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', timeZoneName: 'longOffset' });

// Cairo's UTC offset at an instant, in ms ("GMT+03:00" in summer time, "GMT+02:00" otherwise)
const cairoOffset = (date) => {
  const name = offsetFormat.formatToParts(date).find(({ type }) => type === 'timeZoneName').value;
  const match = name.match(/([+-])(\d{2}):(\d{2})/);
  return match ? (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) * 60000 : 0;
};

// Date filters are Cairo calendar days: the instant a "YYYY-MM-DD" day starts in Cairo
export const cairoDayStart = (day) => {
  const utcMidnight = new Date(`${day}T00:00:00Z`);
  const guess = new Date(utcMidnight.getTime() - cairoOffset(utcMidnight));
  return new Date(utcMidnight.getTime() - cairoOffset(guess));
};

// The "YYYY-MM-DD" after a day
export const nextDay = (day) => new Date(new Date(`${day}T00:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10);
