export function deviceZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

export function zoneChoices(selected: string) {
  const zones = typeof Intl.supportedValuesOf === 'function'
    ? Intl.supportedValuesOf('timeZone') : [];
  return [...new Set([selected, deviceZone(), 'UTC', ...zones].filter(Boolean))];
}

export function localDate(timeZone: string) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

export function basics(timezone: string, city: string, birth: string) {
  return {
    timezone,
    ...(city.trim() && { current_city: city.trim() }),
    ...(birth && { birth_date: birth }),
  };
}
