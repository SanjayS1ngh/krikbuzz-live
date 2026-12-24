const KEEP = 200; // older messages are dropped, so a long evening doesn't fill the phone's memory

// Adds messages by id: each shows once, in order, however many ways it arrives
// (loaded over HTTP, pushed over the WebSocket, or the answer to my own message).
export function addMessages(list, incoming) {
  const known = new Set(list.map((m) => m.id));
  const fresh = incoming.filter((m) => !known.has(m.id));
  if (fresh.length === 0) return list;
  return [...list, ...fresh].sort((a, b) => a.id - b.id).slice(-KEEP);
}
