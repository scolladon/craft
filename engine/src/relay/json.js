// Shapes the relay's parsers share.

export const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

// Unparseable text yields undefined: each caller words its own refusal.
export const parseJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};
