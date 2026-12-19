// Estimates calories and protein from a photo and/or a short note, for the signed-in person.
//
// Off until the owner adds the key (README, "Optional features"):
//   ANTHROPIC_API_KEY   required. Without it, {"ping":true} answers {"ready":false} and the app hides the feature.
//   FOOD_MODEL          optional, the model to use.
//   FOOD_DAILY_LIMIT    optional, estimates per person per day (default 20).
// The key never leaves this function. Supabase checks the caller's sign-in before this code runs (verify_jwt).
import { createClient } from "npm:@supabase/supabase-js@2";

const MODEL = Deno.env.get("FOOD_MODEL") ?? "claude-sonnet-5-5";
// Lets the model look up a company's published nutrition numbers instead of recalling them. Set FOOD_SEARCH to "off" to disable.
const SEARCH = (Deno.env.get("FOOD_SEARCH") ?? "on") !== "off";
const MAX_SEARCHES = 5;
const DAILY_LIMIT = Number(Deno.env.get("FOOD_DAILY_LIMIT") ?? "20");
const MAX_IMAGE_CHARS = 2_800_000; // about 2 MB of JPEG as base64
const MAX_IMAGES = 3; // photos for one meal; the app shrinks each to about 150 KB first

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const RULES = `You estimate nutrition for a personal food log.
Rules:
- List each distinct food or drink as its own item.
- For any named menu item or packaged product from a restaurant or company (a chain, a brand, a receipt or order screen line), use that company's published nutrition numbers for that exact item and size. Do not guess higher or lower than the published figure. If you have a web search tool, search for the company's current nutrition guide and use the numbers you find for each named item rather than relying on memory. Look up every named item, including sides, sauces and drinks, not only the main dishes: if the first results don't list an item, search again for that item by name before falling back to an estimate. If the menu lists an item by count (4, 5 or 6 pieces) and the person had a different number, use the per-piece figure. For fountain drinks, use the restaurant's regular cup unless a size is given. If you can't find the published number, estimate from the closest published item and say which one in the note.
- On an order screen or receipt, a line's name is the item ordered and the smaller lines under it are changes to that item. Start from the named item's published numbers, then add each extra or premium listed, and swap or remove ingredients marked as replaced or "no included". Only add up components one by one when the item is a build-your-own bowl with no menu name.
- For build-your-own places (Cava, Sweetgreen, Chipotle), add up the published numbers for each listed component and return the bowl as one item. Only mention uncertainty when a portion or ingredient isn't visible or listed.
- Sides and extras that come with an entree are part of the order: list them as their own items with their published numbers.
- If the note says something was shared or split (for example "shared between 4 of us"), return only the person's own share: divide that item's c and p by the number of people, and say so in the note. Never log a whole shared plate as one person's food. If they didn't say how it was split, assume an even split.
- For a nutrition label, use the per-serving numbers; assume 1 serving unless the note says otherwise.
- For home food, estimate typical portions from what's visible. Count tortillas individually.
- c is calories for ONE unit, p is protein grams for ONE unit, q is how many units.
- Give your answer by calling record_estimate once: items (each with n = short name, c = calories per unit, p = protein grams per unit, q = how many units), and note = one short sentence of at most 25 words, only if something was assumed.
- If there is no food or nutrition info, call record_estimate with no items and a short reason as the note.`;

// The answer comes back as this tool's input, which the API always returns as valid JSON. Free-text JSON could come back
// with a stray bracket (seen with "everything" orders), which failed the whole estimate.
const RECORD = {
  name: "record_estimate",
  description: "Record the final calorie and protein estimate.",
  input_schema: {
    type: "object",
    properties: {
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            n: { type: "string", description: "short name" },
            c: { type: "number", description: "calories per unit" },
            p: { type: "number", description: "protein grams per unit" },
            q: { type: "number", description: "number of units" },
          },
          required: ["n", "c", "p", "q"],
        },
      },
      note: { type: "string", description: "one short sentence, only if something was assumed" },
    },
    required: ["items"],
  },
};

// The model sometimes passes the items list as a JSON string inside the tool input, at times with stray text after it
// (seen: `[...]</invoke>`). Read an array, a clean string, or the [...] part of a messy string.
function readItems(raw: unknown): { n: string; c: number; p: number; q: number }[] {
  let v: unknown = raw;
  if (typeof v === "string") {
    const t = v.trim();
    try { v = JSON.parse(t); } catch {
      const a = t.indexOf("["), b = t.lastIndexOf("]");
      try { v = a >= 0 && b > a ? JSON.parse(t.slice(a, b + 1)) : []; } catch { v = []; }
    }
  }
  return (Array.isArray(v) ? v : [])
    .map((x: { n?: unknown; c?: unknown; p?: unknown; q?: unknown }) => ({ n: String(x?.n ?? "").slice(0, 80), c: Number(x?.c) || 0, p: Number(x?.p) || 0, q: Number(x?.q) || 1 }))
    .filter((x) => x.n);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const key = Deno.env.get("ANTHROPIC_API_KEY");
  const body = await req.json().catch(() => ({}));
  if (body?.ping) return json({ ready: !!key });
  if (!key) return json({ error: "not_configured" }, 503);

  const note = typeof body.note === "string" ? body.note.slice(0, 500) : "";
  const who = typeof body.who === "string" ? body.who.slice(0, 300) : "";
  // Up to MAX_IMAGES photos for one meal (e.g. the plate and its label). Older apps send one as `image`.
  const images: string[] = Array.isArray(body.images)
    ? body.images.filter((x: unknown) => typeof x === "string" && x).slice(0, MAX_IMAGES)
    : typeof body.image === "string" && body.image ? [body.image] : [];
  if (!note && !images.length) return json({ error: "empty" }, 400);
  if (images.some((x) => x.length > MAX_IMAGE_CHARS || !/^[A-Za-z0-9+/=]+$/.test(x))) return json({ error: "image_rejected" }, 400);

  // Act as the caller, so the usage counter is theirs and row-level security applies.
  const sb = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY") ?? req.headers.get("apikey") ?? "",
    { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } },
  );
  const { data: allowed, error: limitErr } = await sb.rpc("use_ai", { p_kind: "food", p_limit: DAILY_LIMIT });
  if (limitErr) return json({ error: "session_expired" }, 401);
  if (!allowed) return json({ error: "rate_limited" }, 429);

  const content: unknown[] = [];
  for (const data of images) content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } });
  const seen = images.length > 1
    ? `The ${images.length} images are all of one meal: its food, a receipt, an order screen, or a nutrition label. Count each food once, even if it shows in more than one image.`
    : images.length ? "The image shows their food, a receipt, an order screen, or a nutrition label." : "There is no image; use only the note.";
  content.push({
    type: "text",
    text: `${RULES}\n\nAbout the person: ${who || "(not given)"}\n${seen}\nTheir note: "${note.replace(/"/g, "'") || "(none)"}"`,
  });

  // force: make the model answer with record_estimate right away (used when it answered in plain text instead). Web search
  // stays listed so earlier search results in the conversation are still valid.
  const call = (messages: unknown[], search: boolean, force = false) =>
    fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 2500,
        messages,
        tools: [...(search ? [{ type: "web_search_20250305", name: "web_search", max_uses: MAX_SEARCHES }] : []), RECORD],
        ...(force ? { tool_choice: { type: "tool", name: RECORD.name } } : {}),
      }),
    });

  const messages: unknown[] = [{ role: "user", content }];
  let search = SEARCH;
  let res = await call(messages, search);
  if (!res.ok && search && res.status === 400) {
    // Web search can be turned off for the organization, or not supported by the chosen model. Fall back to no search.
    console.error("anthropic search off", (await res.text()).slice(0, 300));
    search = false;
    res = await call(messages, search);
  }
  if (!res.ok) {
    console.error("anthropic", res.status, (await res.text()).slice(0, 300));
    return json({ error: res.status === 429 ? "rate_limited" : "upstream" }, 502);
  }
  let out = await res.json();
  // A long search turn can pause. Send the partial answer back unchanged to let it finish.
  for (let i = 0; i < 2 && out?.stop_reason === "pause_turn"; i++) {
    messages.push({ role: "assistant", content: out.content });
    res = await call(messages, search);
    if (!res.ok) {
      console.error("anthropic", res.status, (await res.text()).slice(0, 300));
      return json({ error: res.status === 429 ? "rate_limited" : "upstream" }, 502);
    }
    out = await res.json();
  }
  type Block = { type: string; name?: string; input?: { items?: unknown; note?: unknown }; text?: string };
  const recorded = (o: { content?: Block[] }) => (o?.content ?? []).find((b) => b.type === "tool_use" && b.name === RECORD.name)?.input;
  let est = recorded(out);
  if (!est) {
    // It answered in text instead of calling the tool: hand that back and make it record the answer. Forced tool input
    // is always valid JSON, so a stray bracket in the text no longer fails the estimate.
    messages.push({ role: "assistant", content: out.content });
    messages.push({ role: "user", content: "Record that estimate with record_estimate." });
    res = await call(messages, search, true);
    if (!res.ok) {
      console.error("anthropic", res.status, (await res.text()).slice(0, 300));
      return json({ error: res.status === 429 ? "rate_limited" : "upstream" }, 502);
    }
    out = await res.json();
    est = recorded(out);
  }
  if (!est) {
    // Log what came back so a failed estimate can be diagnosed from the function logs.
    const text = (out?.content ?? []).filter((b: Block) => b.type === "text").map((b: Block) => b.text).join("");
    console.error("no_estimate", out?.stop_reason, text.slice(0, 600));
    return json({ error: "invalid_json" }, 502);
  }
  let items = readItems(est.items);
  if (!items.length && typeof est.items === "string") {
    // The items came back as text that couldn't be read. Ask once more for a proper list.
    console.error("items_string", String(est.items).slice(0, 300));
    messages.push({ role: "assistant", content: out.content });
    const id = (out?.content ?? []).find((b: Block) => b.type === "tool_use" && b.name === RECORD.name)?.id;
    messages.push({ role: "user", content: id
      ? [{ type: "tool_result", tool_use_id: id, is_error: true, content: "items must be an array of objects, not a string. Record the same estimate again." }]
      : "items must be an array of objects, not a string. Record the same estimate again." });
    res = await call(messages, search, true);
    if (res.ok) {
      const again = await res.json();
      const est2 = recorded(again);
      if (est2) { const it2 = readItems(est2.items); if (it2.length) { items = it2; est = est2; out = again; } }
    }
  }
  // An empty answer with no reason given is suspicious: log the raw tool input so it can be diagnosed.
  if (!items.length) console.error("empty_estimate", out?.stop_reason, JSON.stringify(est).slice(0, 600));
  return json({ items, note: String(est.note ?? "") });
});
