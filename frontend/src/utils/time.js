// Database timestamps without an offset represent UTC.
export const serverDate = value => new Date(
  typeof value === 'string' && !/(Z|[+-]\d{2}:?\d{2})$/i.test(value) ? `${value}Z` : value
);
