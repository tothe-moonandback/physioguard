// Netlify serverless proxy for Gemini. The API key lives only in the site's environment variables
// (Site settings > Environment variables > GEMINI_API_KEY), so no user ever needs their own key.
// Limits: requests are size-capped and only the generateContent call is forwarded.
const ALLOWED_MODELS = /^gemini-[a-z0-9.\-]+$/i;
const MAX_BODY = 60_000;

export default async (req) => {
  if (req.method !== 'POST') return json({ error: { message: 'Use POST' } }, 405);
  const key = process.env.GEMINI_API_KEY;
  if (!key) return json({ error: { message: 'GEMINI_API_KEY is not set on the server' } }, 500);
  const raw = await req.text();
  if (raw.length > MAX_BODY) return json({ error: { message: 'Request too large' } }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: { message: 'Invalid JSON' } }, 400); }
  const model = String(body.model || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite');
  if (!ALLOWED_MODELS.test(model)) return json({ error: { message: 'Model not allowed' } }, 400);
  const payload = body.payload || {};
  // keep the output short and cheap regardless of what the browser asks for
  payload.generationConfig = { ...(payload.generationConfig || {}), maxOutputTokens: Math.min(800, payload.generationConfig?.maxOutputTokens || 600) };
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  return new Response(text, { status: res.status, headers: { 'Content-Type': 'application/json' } });
};

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
}

export const config = { path: '/api/gemini' };
