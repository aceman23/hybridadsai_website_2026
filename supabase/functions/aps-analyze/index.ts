import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const NOT_AVAILABLE = "Not Available";

const FIELDS = ["name", "address", "phone", "primary_category", "secondary_category", "website"] as const;
type Field = typeof FIELDS[number];
type FieldStatus = "consistent" | "inconsistent" | "not_available";
type Platform = "openai" | "gemini" | "copilot" | "grok" | "perplexity";

interface BusinessInfo {
  name: string;
  address: string;
  phone: string;
  primary_category: string;
  secondary_category: string;
  website: string;
}

interface PlatformResult {
  platform: Platform;
  data: BusinessInfo;
  scores: Record<Field, FieldStatus>;
  percentage: number;
}

interface AnalysisReport {
  url: string;
  groundTruth: BusinessInfo;
  results: PlatformResult[];
  overallScore: number;
  generatedAt: string;
  isDemo: boolean;
  unavailable?: Platform[];
  estimated?: Platform[];
  websiteUnreadable?: boolean;
}

const DEMO_GROUND_TRUTH: BusinessInfo = {
  name: "Hybrid Ads",
  address: "1234 Wilshire Blvd, Los Angeles, CA 90025",
  phone: "(485) 555-0192",
  primary_category: "Digital Marketing Agency",
  secondary_category: "AI Advertising Technology",
  website: "hybridads.ai",
};

const DEMO_AI_RESPONSES: Record<Platform, BusinessInfo> = {
  openai: { name: NOT_AVAILABLE, address: NOT_AVAILABLE, phone: NOT_AVAILABLE, primary_category: NOT_AVAILABLE, secondary_category: NOT_AVAILABLE, website: NOT_AVAILABLE },
  gemini: { name: NOT_AVAILABLE, address: NOT_AVAILABLE, phone: NOT_AVAILABLE, primary_category: NOT_AVAILABLE, secondary_category: NOT_AVAILABLE, website: NOT_AVAILABLE },
  copilot: { name: NOT_AVAILABLE, address: NOT_AVAILABLE, phone: NOT_AVAILABLE, primary_category: NOT_AVAILABLE, secondary_category: NOT_AVAILABLE, website: NOT_AVAILABLE },
  grok: { name: "Hybrid Ads", address: "1234 Wilshire Blvd, Los Angeles, CA 90025", phone: NOT_AVAILABLE, primary_category: "Digital Marketing Agency", secondary_category: NOT_AVAILABLE, website: "hybridads.ai" },
  perplexity: { name: NOT_AVAILABLE, address: NOT_AVAILABLE, phone: NOT_AVAILABLE, primary_category: NOT_AVAILABLE, secondary_category: NOT_AVAILABLE, website: NOT_AVAILABLE },
};

function isNA(v: string): boolean {
  const t = (v || "").trim().toLowerCase();
  return t === "" || t === "not available";
}

function normalize(f: Field, v: string): string {
  const t = v.trim().toLowerCase();
  if (f === "phone") return t.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (f === "website") return t.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
  if (f === "name") return t.replace(/[^a-z0-9]+/g, "");
  return t.replace(/[^a-z0-9]+/g, " ").trim();
}

function scoreField(f: Field, aiVal: string, gtVal: string): FieldStatus {
  const aiNA = isNA(aiVal);
  const gtNA = isNA(gtVal);
  if (aiNA && gtNA) return "consistent";
  if (aiNA) return "not_available";
  if (gtNA) return "inconsistent";
  const ai = normalize(f, aiVal);
  const gt = normalize(f, gtVal);
  return ai === gt || ai.includes(gt) || gt.includes(ai) ? "consistent" : "inconsistent";
}

function buildResult(platform: Platform, data: BusinessInfo, ground: BusinessInfo): PlatformResult {
  const scores = {} as Record<Field, FieldStatus>;
  for (const f of FIELDS) scores[f] = scoreField(f, data[f], ground[f]);
  const knownFields = FIELDS.filter(f => !isNA(ground[f]));
  const consistent = knownFields.filter(f => scores[f] === "consistent").length;
  const percentage = knownFields.length ? Math.round((consistent / knownFields.length) * 100) : 0;
  return { platform, data, scores, percentage };
}

function buildDemoReport(url: string): AnalysisReport {
  const platforms: Platform[] = ["openai", "gemini", "copilot", "grok", "perplexity"];
  const results = platforms.map(p => buildResult(p, DEMO_AI_RESPONSES[p], DEMO_GROUND_TRUTH));
  const overallScore = Math.round(results.reduce((s, r) => s + r.percentage, 0) / results.length);
  return { url, groundTruth: DEMO_GROUND_TRUTH, results, overallScore, generatedAt: new Date().toISOString(), isDemo: true };
}

function parseJSON(text: string): BusinessInfo {
  try {
    const cleaned = text.replace(/```json|```/g, "").trim();
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return { ...NA_BUSINESS };
    const p = JSON.parse(match[0]);
    return {
      name: p.name || NOT_AVAILABLE,
      address: p.address || NOT_AVAILABLE,
      phone: p.phone || NOT_AVAILABLE,
      primary_category: p.primary_category || NOT_AVAILABLE,
      secondary_category: p.secondary_category || NOT_AVAILABLE,
      website: p.website || NOT_AVAILABLE,
    };
  } catch {
    return { ...NA_BUSINESS };
  }
}

async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return res;
  } finally {
    clearTimeout(id);
  }
}

async function fetchSiteHTML(url: string): Promise<string> {
  const normalized = url.startsWith("http") ? url : `https://${url}`;
  const res = await fetchWithTimeout(normalized, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; HybridAdsBot/1.0)", Accept: "text/html" },
    redirect: "follow",
  }, 15000);
  if (!res.ok) throw new Error(`Website returned ${res.status}`);
  const raw = await res.text();
  const jsonLd = [...raw.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]).join("\n");
  const cleaned = raw
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/\s+/g, " ");
  return `${jsonLd.slice(0, 5000)}\n${cleaned}`.slice(0, 14000);
}

const PROMPT = (url: string) =>
  `A user asked about the business at: ${url}. Based on your knowledge, respond ONLY with valid JSON (no markdown): {"name":"","address":"","phone":"","primary_category":"","secondary_category":"","website":""}. Use "Not Available" for unknown fields.`;

async function readJson(res: Response, provider: string) {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message || body?.error || res.statusText;
    throw new Error(`${provider} ${res.status}: ${typeof msg === "string" ? msg.slice(0, 200) : "request failed"}`);
  }
  return body;
}

async function chatCompletion(endpoint: string, key: string, model: string, messages: unknown[], provider: string, maxTokens = 300): Promise<string> {
  const res = await fetchWithTimeout(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages, temperature: 0, max_tokens: maxTokens }),
  }, 25000);
  const d = await readJson(res, provider);
  return d.choices?.[0]?.message?.content || "{}";
}

const EXTRACT_PROMPT = (url: string, html: string) =>
  `From this website HTML, extract ONLY JSON with keys: name, address, phone, primary_category, secondary_category, website. Use "Not Available" for missing fields. Prioritize schema.org/LocalBusiness JSON-LD, then the page title, meta description, headings, and footer. Respond ONLY with valid JSON.\n\nURL: ${url}\nHTML:\n${html}`;

async function extractGroundTruth(html: string, url: string, openaiKey: string, geminiKey: string): Promise<BusinessInfo> {
  try {
    const content = await chatCompletion("https://api.openai.com/v1/chat/completions", openaiKey, "gpt-4o-mini", [{ role: "user", content: EXTRACT_PROMPT(url, html) }], "OpenAI", 350);
    return parseJSON(content);
  } catch (e) {
    if (!geminiKey) throw e;
    console.error("[aps-analyze] OpenAI extraction failed, falling back to Gemini:", e instanceof Error ? e.message : e);
    return parseJSON(await geminiGenerate(EXTRACT_PROMPT(url, html), geminiKey));
  }
}

const queryOpenAI = (url: string, key: string) =>
  chatCompletion("https://api.openai.com/v1/chat/completions", key, "gpt-4o-mini", [{ role: "user", content: PROMPT(url) }], "OpenAI").then(parseJSON);

const queryCopilot = (url: string, key: string) =>
  chatCompletion("https://api.openai.com/v1/chat/completions", key, "gpt-4o-mini", [{ role: "system", content: "You are Microsoft Copilot." }, { role: "user", content: PROMPT(url) }], "Copilot").then(parseJSON);

const queryGrok = (url: string, key: string) =>
  chatCompletion("https://api.x.ai/v1/chat/completions", key, "grok-3-mini", [{ role: "user", content: PROMPT(url) }], "Grok", 2000).then(parseJSON);

const queryPerplexity = (url: string, key: string) =>
  chatCompletion("https://api.perplexity.ai/chat/completions", key, "sonar", [{ role: "user", content: PROMPT(url) }], "Perplexity").then(parseJSON);

async function geminiGenerate(prompt: string, key: string, system?: string, attempt = 0): Promise<string> {
  const res = await fetchWithTimeout(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 2000 },
    }),
  }, 25000);
  if ((res.status === 429 || res.status === 503) && attempt < 2) {
    await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
    return geminiGenerate(prompt, key, system, attempt + 1);
  }
  const d = await readJson(res, "Gemini");
  return d.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
}

const queryGemini = (url: string, key: string) => geminiGenerate(PROMPT(url), key).then(parseJSON);

const PERSONAS: Partial<Record<Platform, string>> = {
  openai: "You are ChatGPT, an assistant by OpenAI. Answer only from what you reliably know.",
  copilot: "You are Microsoft Copilot. Answer only from what you reliably know.",
  grok: "You are Grok, an assistant by xAI. Answer only from what you reliably know.",
  perplexity: "You are Perplexity, an AI answer engine. Answer only from what you reliably know.",
};

const NA_BUSINESS: BusinessInfo = { name: NOT_AVAILABLE, address: NOT_AVAILABLE, phone: NOT_AVAILABLE, primary_category: NOT_AVAILABLE, secondary_category: NOT_AVAILABLE, website: NOT_AVAILABLE };

async function safeQuery(name: string, errors: Record<string, string>, fn: () => Promise<BusinessInfo>): Promise<BusinessInfo> {
  try {
    return await fn();
  } catch (e) {
    errors[name] = e instanceof Error ? e.message : String(e);
    console.error(`[aps-analyze] ${name} failed:`, errors[name]);
    return { ...NA_BUSINESS };
  }
}

async function runLiveAnalysis(url: string): Promise<AnalysisReport> {
  const openaiKey = Deno.env.get("OPENAI_API_KEY") || "";
  const geminiKey = Deno.env.get("GEMINI_API_KEY") || "";
  const xaiKey = Deno.env.get("XAI_API_KEY") || "";
  const perplexityKey = Deno.env.get("PERPLEXITY_API_KEY") || "";
  const errors: Record<string, string> = {};

  const groundTruth = await safeQuery("website", errors, async () => {
    const html = await fetchSiteHTML(url);
    return await extractGroundTruth(html, url, openaiKey, geminiKey);
  });
  if (groundTruth.website === NOT_AVAILABLE) groundTruth.website = url;
  const thinSite = FIELDS.filter(f => f !== "website" && !isNA(groundTruth[f])).length === 0;

  const estimated: Platform[] = [];
  const withFallback = async (platform: Platform, key: string, fn: () => Promise<BusinessInfo>): Promise<BusinessInfo> => {
    try {
      if (!key) throw new Error("API key not configured");
      return await fn();
    } catch (e) {
      console.error(`[aps-analyze] ${platform} failed:`, e instanceof Error ? e.message : e);
      if (!geminiKey) {
        errors[platform] = "unavailable";
        return { ...NA_BUSINESS };
      }
      const data = await safeQuery(platform, errors, () => geminiGenerate(PROMPT(url), geminiKey, PERSONAS[platform]).then(parseJSON));
      if (!errors[platform]) estimated.push(platform);
      return data;
    }
  };

  const [openaiData, geminiData, copilotData, grokData, perplexityData] = await Promise.all([
    withFallback("openai", openaiKey, () => queryOpenAI(url, openaiKey)),
    geminiKey ? safeQuery("gemini", errors, () => queryGemini(url, geminiKey)) : Promise.resolve((errors.gemini = "unavailable", { ...NA_BUSINESS })),
    withFallback("copilot", openaiKey, () => queryCopilot(url, openaiKey)),
    withFallback("grok", xaiKey, () => queryGrok(url, xaiKey)),
    withFallback("perplexity", perplexityKey, () => queryPerplexity(url, perplexityKey)),
  ]);

  const platforms: Platform[] = ["openai", "gemini", "copilot", "grok", "perplexity"];
  const datas = [openaiData, geminiData, copilotData, grokData, perplexityData];
  const results = platforms.map((p, i) => buildResult(p, datas[i], groundTruth));
  const unavailable = platforms.filter(p => errors[p]);
  const scored = results.filter(r => !errors[r.platform]);
  const overallScore = scored.length ? Math.round(scored.reduce((s, r) => s + r.percentage, 0) / scored.length) : 0;

  return { url, groundTruth, results, overallScore, generatedAt: new Date().toISOString(), isDemo: false, unavailable, estimated, websiteUnreadable: Boolean(errors.website) || thinSite };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const { url } = await req.json();
    if (!url || typeof url !== "string") {
      return new Response(JSON.stringify({ error: "Invalid URL" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const isDemo = !Deno.env.get("OPENAI_API_KEY") && !Deno.env.get("GEMINI_API_KEY");

    const report = isDemo ? buildDemoReport(url.trim()) : await runLiveAnalysis(url.trim());

    return new Response(JSON.stringify(report), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Analysis failed";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
