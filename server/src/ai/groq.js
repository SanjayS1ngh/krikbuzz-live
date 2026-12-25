// The one place that talks to Groq. Every caller must cope with it failing:
// it throws when there is no key, when Groq is slow or down, or over its limit.

const URL = 'https://api.groq.com/openai/v1/chat/completions';

export const aiReady = () => Boolean(process.env.GROQ_API_KEY);

// `system` holds our orders. `data` is sent as JSON in the user turn, so text
// written by fans stays data and doesn't mix with the orders.
// Each model has its own daily limit, so when one fails the next in `models` is tried.
export async function askGroq({ models, ...request }) {
  let problem;
  for (const model of models) {
    try {
      return await askModel(model, request);
    } catch (err) {
      problem = new Error(`${model}: ${err.message}`);
    }
  }
  throw problem;
}

async function askModel(model, { system, data, format, maxTokens, timeoutMs, temperature = 0 }) {
  const res = await fetch(URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify({
      model,
      temperature,
      reasoning_effort: 'low',
      max_completion_tokens: maxTokens, // includes the model's hidden reasoning
      ...(format && { response_format: format }),
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: JSON.stringify(data) },
      ],
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Groq answered ${res.status}`);
  const text = (await res.json()).choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('Groq sent an empty answer');
  return text;
}
