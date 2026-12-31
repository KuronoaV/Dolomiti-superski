/** A mountain bulletin as the Open Data Hub passes it on, written at this time (Rome). days: { code, low, high, zero, line, wind, title, text } from that day on; later: the letters of the days after. */
exports.bulletin = (at, days, later = ['b', 'c', 'r', 'e']) => {
  const plus = (n) => `${new Date(Date.parse(`${at.slice(0, 10)}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)}T00:00:00`;
  return { Id: 1, Date: `${at}:00`, Mountain: days.map((d, i) => ({ Date: plus(i), Title: d.title || '', WeatherDesc: d.text || '', Zerolimit: String(d.zero ?? 1500), Temp2000: d.low, Temp3000: d.high ?? d.low - 6, NorthCode: 'a', SouthCode: d.code, WindCode: d.wind || 'H1', Snowlimit: d.line || ['300', '800'] })), Forecast: later.map((c, i) => ({ Date: plus(days.length + i), WeatherCode: c })) };
};
