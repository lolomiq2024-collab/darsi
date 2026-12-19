import type { Express, Request } from "express";

type SearchItem = {
  id: { videoId?: string };
  snippet: { title: string; description: string; channelTitle: string };
};

type VideoDetails = {
  id: string;
  snippet: { title: string; description: string; channelTitle: string };
  statistics?: { viewCount?: string };
};

const videoCache = new Map<string, { expiresAt: number; payload: object }>();
// Best-effort process-local throttle. Production deployments needing durable per-user quotas
// should move this to authenticated, shared storage; restarts/replicas reset this counter.
const aiRequests = new Map<string, number[]>();

type ChatMessage = { role: "system" | "user"; content: string };

// Generic OpenAI-compatible chat-completions client. Works with Gemini, OpenAI, Groq, OpenRouter, etc.
// Configure with AI_API_URL (base URL, e.g. https://generativelanguage.googleapis.com/v1beta/openai),
// AI_API_KEY and AI_MODEL.
function getAiConfig() {
  const apiUrl = process.env.AI_API_URL;
  const apiKey = process.env.AI_API_KEY;
  const model = process.env.AI_MODEL;
  if (!apiUrl || !apiKey || !model) return null;
  return { apiUrl: apiUrl.replace(/\/$/, ""), apiKey, model };
}

async function chatCompletion(config: NonNullable<ReturnType<typeof getAiConfig>>, messages: ChatMessage[]): Promise<string | null> {
  const upstream = await fetch(`${config.apiUrl}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: config.model, messages }),
    signal: AbortSignal.timeout(25_000),
  });
  const data = (await upstream.json()) as { choices?: Array<{ message?: { content?: string } }>; error?: unknown };
  if (!upstream.ok || data.error) return null;
  return data.choices?.[0]?.message?.content ?? "";
}

function clientKey(req: Request) {
  return req.ip || req.socket.remoteAddress || "unknown";
}

function hasEditionMention(title: string, description: string, edition: string) {
  const haystack = `${title} ${description}`.toLocaleLowerCase("ar");
  const needle = edition.trim().toLocaleLowerCase("ar");
  if (!needle) return false;
  if (haystack.includes(needle)) return true;
  const digits = needle.match(/[0-9٠-٩]{4,}/g) ?? [];
  return digits.some((digit) => haystack.includes(digit));
}

export function validateGroundedLessonRequest(body: unknown): { value?: { lessonTitle: string; subject: string; grade: string; edition: string; excerpt: string }; error?: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "بيانات الدرس غير صالحة." };
  const record = body as Record<string, unknown>;
  const text = (key: string, limit: number) => typeof record[key] === "string" ? record[key].trim().slice(0, limit) : "";
  const lessonTitle = text("lessonTitle", 160);
  const subject = text("subject", 80);
  const excerpt = text("excerpt", 6000);
  if (!lessonTitle || !subject) return { error: "يلزم تحديد المادة وعنوان الدرس." };
  if (excerpt.length < 20) return { error: "لا يوجد مقتطف كافٍ من نص الدرس؛ لا يمكن إنشاء محتوى مستند إلى الكتاب دون نص مصدر." };
  return { value: { lessonTitle, subject, grade: text("grade", 80), edition: text("edition", 80), excerpt } };
}

export function parseGeneratedQuiz(content: string): Array<{ id: string; prompt: string; options: string[]; correctIndex: number; explanation: string }> | null {
  const json = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    const parsed: unknown = JSON.parse(json);
    const questions = parsed && typeof parsed === "object" && "questions" in parsed ? (parsed as { questions?: unknown }).questions : null;
    if (!Array.isArray(questions) || questions.length < 3 || questions.length > 5) return null;
    const result = [];
    for (let index = 0; index < questions.length; index += 1) {
      const item = questions[index] as Record<string, unknown>;
      if (!item || typeof item !== "object" || typeof item.prompt !== "string" || !Array.isArray(item.options) || item.options.length < 2 || item.options.length > 4 || !item.options.every((option) => typeof option === "string" && option.trim().length > 0) || !Number.isInteger(item.correctIndex) || (item.correctIndex as number) < 0 || (item.correctIndex as number) >= item.options.length || typeof item.explanation !== "string") return null;
      result.push({ id: `pdf-q${index + 1}`, prompt: item.prompt.trim().slice(0, 500), options: item.options.map((option: string) => option.trim().slice(0, 240)), correctIndex: item.correctIndex as number, explanation: item.explanation.trim().slice(0, 700) });
    }
    return result;
  } catch {
    return null;
  }
}

export function registerStudyRoutes(app: Express) {
  app.get("/api/study/videos", async (req, res) => {
    const query = String(req.query.query ?? "").trim().slice(0, 180);
    const edition = String(req.query.edition ?? "").trim().slice(0, 80);
    const apiKey = process.env.YOUTUBE_API_KEY;
    if (!apiKey) {
      res.json({ configured: false, videos: [] });
      return;
    }
    if (!query) {
      res.status(400).json({ error: "أدخل اسم الدرس للبحث." });
      return;
    }

    const cacheKey = `${query}|${edition}`;
    const cached = videoCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    try {
      const searchParams = new URLSearchParams({
        part: "snippet",
        type: "video",
        maxResults: "10",
        q: `${query} ${edition}`.trim(),
        order: "viewCount",
        regionCode: "SA",
        relevanceLanguage: "ar",
        key: apiKey,
      });
      const searchResponse = await fetch(`https://www.googleapis.com/youtube/v3/search?${searchParams}`);
      if (!searchResponse.ok) throw new Error("youtube_search_failed");
      const searchJson = (await searchResponse.json()) as { items?: SearchItem[] };
      const ids = (searchJson.items ?? []).map((item) => item.id.videoId).filter((id): id is string => Boolean(id));
      if (!ids.length) {
        const empty = { configured: true, videos: [] };
        videoCache.set(cacheKey, { expiresAt: Date.now() + 5 * 60_000, payload: empty });
        res.json(empty);
        return;
      }

      const detailParams = new URLSearchParams({ part: "snippet,statistics", id: ids.join(","), key: apiKey });
      const detailsResponse = await fetch(`https://www.googleapis.com/youtube/v3/videos?${detailParams}`);
      if (!detailsResponse.ok) throw new Error("youtube_details_failed");
      const detailsJson = (await detailsResponse.json()) as { items?: VideoDetails[] };
      const videos = (detailsJson.items ?? []).map((video) => {
        const editionMatch = hasEditionMention(video.snippet.title, video.snippet.description, edition);
        return {
          id: video.id,
          title: video.snippet.title,
          channel: video.snippet.channelTitle,
          views: Number(video.statistics?.viewCount ?? 0),
          editionMatch,
          matchNote: editionMatch ? "ذُكرت الطبعة في العنوان أو الوصف" : "الطبعة غير مؤكدة في الوصف",
        };
      }).sort((a, b) => Number(b.editionMatch) - Number(a.editionMatch) || b.views - a.views);

      const payload = { configured: true, videos };
      videoCache.set(cacheKey, { expiresAt: Date.now() + 5 * 60_000, payload });
      res.json(payload);
    } catch {
      res.status(502).json({ error: "تعذر الحصول على بيانات الفيديو حاليًا. جرّب البحث المباشر داخل YouTube." });
    }
  });

  app.post("/api/study/explain", async (req, res) => {
    const now = Date.now();
    const key = clientKey(req);
    const recent = (aiRequests.get(key) ?? []).filter((time) => now - time < 5 * 60_000);
    if (recent.length >= 3) {
      res.status(429).json({ error: "وصلت إلى حد طلبات الشرح في الوقت الحالي. حاول مجددًا بعد قليل." });
      return;
    }

    const validated = validateGroundedLessonRequest(req.body);
    if (!validated.value) {
      res.status(400).json({ error: validated.error });
      return;
    }
    const { lessonTitle, subject, grade, edition, excerpt } = validated.value;

    const ai = getAiConfig();
    if (!ai) {
      res.status(503).json({ error: "خدمة الذكاء الاصطناعي غير متاحة في بيئة التشغيل الحالية." });
      return;
    }

    if (aiRequests.size > 1000 && !aiRequests.has(key)) aiRequests.delete(aiRequests.keys().next().value as string);
    aiRequests.set(key, [...recent, now]);
    try {
      const content = await chatCompletion(ai, [
            { role: "system", content: "أنت معلم عربي لطيف ودقيق. اشرح بلغة مبسطة ومناسبة للصف بالاعتماد حصريًا على مقتطف الدرس المرسل. لا تضف حقائق أو أمثلة تخصصية غير موجودة فيه؛ إذا كان النص غير كافٍ فقل ذلك صراحة. نظّم الإجابة إلى فكرة الدرس، شرح واضح، وخلاصة. لا تدّع الاطلاع على صفحات أخرى." },
            { role: "user", content: `المادة: ${subject}\nالصف: ${grade || "غير محدد"}\nالطبعة: ${edition || "غير محددة"}\nالدرس: ${lessonTitle}\n\nمقتطف الدرس المصدر:\n${excerpt}` },
      ]);
      if (content === null) {
        res.status(502).json({ error: "لم يتمكن المساعد من إنشاء الشرح الآن. احتفظنا ببيانات الدرس؛ جرّب مرة أخرى لاحقًا." });
        return;
      }
      const explanation = content.trim();
      if (!explanation) {
        res.status(502).json({ error: "وصل رد فارغ من خدمة الشرح. يمكنك إعادة المحاولة." });
        return;
      }
      res.json({ explanation });
    } catch {
      res.status(502).json({ error: "تعذر الاتصال بخدمة الشرح. تحقق من الاتصال ثم أعد المحاولة." });
    }
  });

  app.post("/api/study/quiz", async (req, res) => {
    const validated = validateGroundedLessonRequest(req.body);
    if (!validated.value) {
      res.status(400).json({ error: validated.error });
      return;
    }
    const now = Date.now();
    const key = clientKey(req);
    const recent = (aiRequests.get(key) ?? []).filter((time) => now - time < 5 * 60_000);
    if (recent.length >= 3) {
      res.status(429).json({ error: "وصلت إلى حد طلبات الذكاء الاصطناعي في الوقت الحالي. حاول مجددًا بعد قليل." });
      return;
    }
    const ai = getAiConfig();
    if (!ai) {
      res.status(503).json({ error: "خدمة الذكاء الاصطناعي غير متاحة في بيئة التشغيل الحالية." });
      return;
    }
    if (aiRequests.size > 1000 && !aiRequests.has(key)) aiRequests.delete(aiRequests.keys().next().value as string);
    aiRequests.set(key, [...recent, now]);
    const { lessonTitle, subject, grade, edition, excerpt } = validated.value;
    try {
      const content = await chatCompletion(ai, [
          { role: "system", content: "أنشئ اختبارًا عربيًا من 3 إلى 5 أسئلة اختيار من متعدد، مستندًا حصريًا إلى مقتطف الدرس. لا تسأل عن معلومة غير واردة فيه. أعد JSON فقط بالشكل {\"questions\":[{\"prompt\":\"...\",\"options\":[\"...\",\"...\",\"...\"],\"correctIndex\":0,\"explanation\":\"...\"}]} واجعل الإجابة الصحيحة واحدة ومبررة من النص." },
          { role: "user", content: `المادة: ${subject}\nالصف: ${grade || "غير محدد"}\nالطبعة: ${edition || "غير محددة"}\nالدرس: ${lessonTitle}\n\nمقتطف المصدر:\n${excerpt}` },
      ]);
      if (content === null) {
        res.status(502).json({ error: "لم يتمكن المساعد من إنشاء الاختبار الآن. جرّب مرة أخرى لاحقًا." });
        return;
      }
      const questions = parseGeneratedQuiz(content);
      if (!questions) {
        res.status(502).json({ error: "وصل رد اختبار غير صالح. لم نعرض أسئلة غير متحققة؛ حاول مرة أخرى." });
        return;
      }
      res.json({ questions });
    } catch {
      res.status(502).json({ error: "تعذر الاتصال بخدمة إنشاء الاختبار. تحقق من الاتصال ثم أعد المحاولة." });
    }
  });
}
