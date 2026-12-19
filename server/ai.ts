export type ChatMessage = { role: "system" | "user"; content: string };

// Generic OpenAI-compatible chat-completions client. Works with Gemini, OpenAI, Groq, OpenRouter, etc.
// Configure with AI_API_URL (base URL, e.g. https://generativelanguage.googleapis.com/v1beta/openai),
// AI_API_KEY and AI_MODEL.
export function getAiConfig() {
  const apiUrl = process.env.AI_API_URL;
  const apiKey = process.env.AI_API_KEY;
  const model = process.env.AI_MODEL;
  if (!apiUrl || !apiKey || !model) return null;
  return { apiUrl: apiUrl.replace(/\/$/, ""), apiKey, model };
}

export type AiConfig = NonNullable<ReturnType<typeof getAiConfig>>;

/** Returns the assistant text, or null when the provider answered with an error. */
export async function chatCompletion(config: AiConfig, messages: ChatMessage[], timeoutMs = 25_000): Promise<string | null> {
  const upstream = await fetch(`${config.apiUrl}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: config.model, messages }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = (await upstream.json()) as { choices?: Array<{ message?: { content?: string } }>; error?: unknown };
  if (!upstream.ok || data.error) return null;
  return data.choices?.[0]?.message?.content ?? "";
}
