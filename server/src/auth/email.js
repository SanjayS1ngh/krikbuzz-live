// One spelling for each address: "Fan@Example.com " and "fan@example.com" are the same fan.
export function normaliseEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}
