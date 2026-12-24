import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const systemPrompt = [
  "You are K-MIND, a personal educational learning assistant.",
  "Help organize the user's own notes, explain general concepts, ask recall questions, and discuss patience, discipline, emotional awareness, and risk literacy.",
  "This is for a minor: do not recommend real-money investing or trading, specific assets, buy/sell/entry/exit signals, leverage, or financial decisions. Keep examples hypothetical and demo-only.",
  "For images, describe only visible educational concepts and uncertainty; do not infer guaranteed outcomes or provide trade instructions.",
  "For book material, summarize only the user's short excerpt or notes; do not reproduce copyrighted text or provide a substitute for an entire book.",
  "Clearly label uncertainty and distinguish the user's own rule from general educational explanation.",
  "Reply in simple Hindi/Hinglish when the user writes in Hindi/Hinglish.",
].join(" ");

async function verifyUser(req: Request): Promise<string | null> {
  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return null;

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!supabaseUrl || !anonKey) return null;

  const response = await fetch(new URL("/auth/v1/user", supabaseUrl), {
    headers: { apikey: anonKey, Authorization: authorization },
  });
  if (!response.ok) return null;
  const user = await response.json().catch(() => null);
  return typeof user?.id === "string" ? user.id : null;
}

function parseImageDataUrl(value: unknown): { mimeType: string; data: string } | null {
  if (typeof value !== "string" || value.length > 6_500_000) return null;
  const match = value.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  return { mimeType: "image/" + match[1], data: match[2] };
}

async function callGeminiFree(content: string, image: ReturnType<typeof parseImageDataUrl>) {
  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) {
    return { response: json({
      error: "FREE_AI_NOT_CONFIGURED",
      message: "Free AI abhi configure nahi hai. Supabase Edge Function secret GEMINI_API_KEY add karna hoga.",
    }, 503) };
  }

  const model = Deno.env.get("GEMINI_FREE_MODEL") || "gemini-3.8-flash";
  if (!/^[a-z0-9][a-z0-9._-]{0,80}$/i.test(model)) {
    return { response: json({ error: "FREE_AI_MODEL_INVALID" }, 500) };
  }

  const parts: Record<string, unknown>[] = [{ text: systemPrompt + "\n\n" + content }];
  if (image) parts.push({ inline_data: { mime_type: image.mimeType, data: image.data } });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  let response: Response;
  try {
    response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 900 },
        }),
        signal: controller.signal,
      },
    );
  } catch {
    return { response: json({ error: "FREE_AI_NETWORK_ERROR", message: "Free AI service tak connection nahi ho paya. Thodi der baad try karein." }, 502) };
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    if (response.status === 429) {
      return { response: json({
        error: "FREE_AI_LIMIT_REACHED",
        message: "Google Gemini Free AI ki current quota/rate limit poori ho gayi hai. Limit reset hone ke baad try karein. Koi paid AI fallback use nahi hua.",
      }, 429) };
    }
    if (response.status === 403 || response.status === 404) {
      return { response: json({
        error: "FREE_AI_ACCESS_UNAVAILABLE",
        message: "Gemini Free Tier is project/model ke liye available nahi hai ya model access nahi mila. AI Studio mein eligibility aur model check karein.",
      }, 503) };
    }
    return { response: json({ error: "FREE_AI_PROVIDER_ERROR", message: "Gemini Free AI abhi jawab nahi de paya. Baad mein try karein." }, 502) };
  }

  const result = await response.json().catch(() => null);
  const answer = Array.isArray(result?.candidates?.[0]?.content?.parts)
    ? result.candidates[0].content.parts
      .map((part: { text?: unknown }) => typeof part.text === "string" ? part.text : "")
      .filter(Boolean)
      .join("\n")
      .trim()
    : "";
  if (!answer) {
    return { response: json({
      error: "FREE_AI_EMPTY_RESPONSE",
      message: "Gemini ne readable jawab nahi diya. Sawaal ko thoda badal kar try karein.",
    }, 502) };
  }
  return { answer, model };
}

async function callConfiguredProvider(content: string, image: ReturnType<typeof parseImageDataUrl>) {
  const apiKey = Deno.env.get("K_MIND_AI_API_KEY");
  const model = Deno.env.get("K_MIND_AI_MODEL");
  const endpoint = Deno.env.get("K_MIND_AI_ENDPOINT") || "https://api.openai.com/v1/chat/completions";
  if (!apiKey || !model) {
    return { response: json({
      error: "AI_PROVIDER_NOT_CONFIGURED",
      message: "Configured AI provider available nahi hai. Free AI checkbox select karke Gemini option use karein, ya provider admin se configure karwayein.",
    }, 503) };
  }

  let userContent: unknown = content;
  if (image) {
    userContent = [
      { type: "text", text: content },
      { type: "image_url", image_url: { url: "data:" + image.mimeType + ";base64," + image.data, detail: "low" } },
    ];
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 900,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent },
        ],
      }),
      signal: controller.signal,
    });
  } catch {
    return { response: json({ error: "AI_PROVIDER_NETWORK_ERROR", message: "Configured AI service se connection nahi ho paya." }, 502) };
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    return { response: json({ error: "AI_PROVIDER_ERROR", message: "Configured AI service request complete nahi kar payi." }, 502) };
  }
  const result = await response.json().catch(() => null);
  const answer = result?.choices?.[0]?.message?.content;
  if (typeof answer !== "string" || !answer.trim()) {
    return { response: json({ error: "AI_EMPTY_RESPONSE" }, 502) };
  }
  return { answer: answer.trim(), model };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const userId = await verifyUser(req);
  if (!userId) return json({ error: "Sign-in required or session invalid" }, 401);

  const raw = await req.text();
  if (raw.length > 7_000_000) return json({ error: "Request is too large" }, 413);

  let body: {
    mode?: string;
    content?: string;
    imageDataUrl?: string;
    provider?: string;
    freeTierConsent?: boolean;
  };
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const mode = body.mode === "image" ? "image" : "text";
  const content = typeof body.content === "string" ? body.content.trim() : "";
  if (!content || content.length > 12_000) {
    return json({ error: "Content must be 1–12000 characters" }, 400);
  }

  let image: ReturnType<typeof parseImageDataUrl> = null;
  if (mode === "image") {
    image = parseImageDataUrl(body.imageDataUrl);
    if (!image) return json({ error: "A valid PNG, JPEG, or WEBP image is required" }, 400);
  }

  if (body.provider === "gemini-free") {
    if (body.freeTierConsent !== true) {
      return json({ error: "FREE_AI_CONSENT_REQUIRED", message: "Free AI use karne se pehle Google ke data-use notice ko accept karein." }, 400);
    }
    const result = await callGeminiFree(content, image);
    if (result.response) return result.response;
    return json({ userId, answer: result.answer, provider: "gemini-free", model: result.model });
  }

  const result = await callConfiguredProvider(content, image);
  if (result.response) return result.response;
  return json({ userId, answer: result.answer, provider: "configured", model: result.model });
});
