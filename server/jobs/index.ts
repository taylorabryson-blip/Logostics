// Logostics `jobs` — local job search. Keys stay on the server.
//  1) Careerjet (free partner key, wide coverage of local everyday jobs) when the CAREERJET_KEY secret is set
//  2) Adzuna (already set up) as the fallback, and merged in when Careerjet returns few results
// Every call carries the user's sign-in token; `api_gate` checks it and rate-limits per account.
type Json = Record<string, any>;
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, apikey, authorization, x-client-info", "access-control-allow-methods": "POST, OPTIONS" };
const out = (s: number, b: Json) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "content-type": "application/json", "cache-control": "no-store" } });
const bad = (m: string, code = "bad_request", s = 400) => out(s, { ok: false, error: m, code });
const clip = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").replace(/<[^>]*>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim().slice(0, n);
const okUrl = (u: unknown) => (/^https:\/\//i.test(String(u || "")) ? String(u).slice(0, 900) : "");
const scrub = (s: string, ...k: string[]) => k.reduce((a, x) => (x ? a.split(x).join("***") : a), String(s));
const PER: Json = { Y: "yr", M: "mo", W: "wk", D: "day", H: "hr" };

function cjNorm(j: Json) {
  const d = Date.parse(String(j.date || ""));
  const mn = Number(j.salary_min), mx = Number(j.salary_max);
  const url = okUrl(j.url);
  let h = 0; for (const c of url + j.title) h = ((h << 5) - h + c.charCodeAt(0)) | 0;
  return {
    id: "cj" + (h >>> 0).toString(36), src: "careerjet", title: clip(j.title, 120), company: clip(j.company, 100), location: clip(j.locations, 100),
    snippet: clip(j.description, 600), url, posted: isFinite(d) ? new Date(d).toISOString() : null,
    salary: isFinite(mn) && mn > 0 ? { min: mn, max: isFinite(mx) && mx > 0 ? mx : mn, per: PER[String(j.salary_type)] || "yr", est: false } : null,
    salaryText: clip(j.salary, 60),
  };
}
function azNorm(j: Json) {
  const d = Date.parse(String(j.created || ""));
  const mn = Number(j.salary_min), mx = Number(j.salary_max), stated = String(j.salary_is_predicted ?? "1") === "0";
  return {
    id: "az" + clip(j.id, 60).replace(/[^A-Za-z0-9]/g, ""), src: "adzuna", title: clip(j.title, 120), company: clip(j.company?.display_name, 100), location: clip(j.location?.display_name, 100),
    snippet: clip(j.description, 600), url: okUrl(j.redirect_url), posted: isFinite(d) ? new Date(d).toISOString() : null,
    salary: isFinite(mn) && mn > 0 ? { min: mn, max: isFinite(mx) && mx > 0 ? mx : mn, per: "yr", est: !stated } : null, salaryText: "",
  };
}

export async function handler(req: Request, d: Json): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return bad("POST only", "bad_request", 405);
  let b: Json; try { b = await req.json(); } catch { return bad("Bad JSON"); }
  const tok = String(b.tok || "");
  if (!/^[a-f0-9]{64}$/.test(tok)) return bad("Sign in again.", "auth", 401);
  const loc = clip(b.loc, 60);
  if (!loc || !/^[A-Za-z0-9 ,.'-]+$/.test(loc)) return bad("Enter a city and state, or a ZIP code.");
  const q = clip(b.q, 60).replace(/[^A-Za-z0-9 &+.'-]/g, " ").trim();
  const radius = Math.max(5, Math.min(100, Math.round(Number(b.radius) || 25)));
  const page = Math.max(1, Math.min(10, Math.round(Number(b.page) || 1)));
  const sort = b.sort === "salary" ? "salary" : b.sort === "relevance" ? "relevance" : "date";
  const hours = b.hours === "part" ? "p" : b.hours === "full" ? "f" : "";

  // auth + rate limit. "not configured" only means Adzuna has no key — still signed in.
  let gate: Json | null = null;
  const g = await d.rpc("api_gate", { tok, bucket: "jobs", vid: null });
  if (g.error) {
    const m = String(g.error.message || "");
    if (m === "auth") return bad("Your sign-in expired. Sign in again.", "auth", 401);
    if (m === "rate limit") return bad("Too many searches this hour. Try again later.", "rate_limit", 429);
    if (m !== "not configured") return bad("Search isn't available right now.", "server", 503);
    const st = await d.rpc("fin_status", { tok });
    if (st.error) return bad("Your sign-in expired. Sign in again.", "auth", 401);
  } else gate = g.data;

  const ck = `jb2:${q.toLowerCase()}:${loc.toLowerCase()}:${radius}:${page}:${sort}:${hours}`;
  const hit = await d.cacheGet(ck);
  if (hit) return out(200, { ok: true, ...hit, cached: true });

  const CJ = d.env("CAREERJET_KEY") || "";
  const jobs: Json[] = [], sources: string[] = [];
  let total = 0, note = "";
  if (CJ) {
    const p = new URLSearchParams({ locale_code: "en_US", location: loc, radius: String(radius), sort, page: String(page), page_size: "40", fragment_size: "240",
      user_ip: (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "1.1.1.1", user_agent: (req.headers.get("user-agent") || "Mozilla/5.0").slice(0, 300) });
    if (q) p.set("keywords", q);
    if (hours) p.set("work_hours", hours);
    try {
      const r = await d.fetch(`https://search.api.careerjet.net/v4/query?${p}`, { headers: { authorization: "Basic " + btoa(CJ + ":"), accept: "application/json", referer: "https://logostics.app/" } });
      const j = await r.json().catch(() => null);
      if (r.ok && j && j.type === "JOBS") { for (const x of (j.jobs || []).map(cjNorm)) if (x.title && x.url) jobs.push(x); total += Number(j.hits) || 0; sources.push("Careerjet"); }
      else if (j && j.type === "LOCATIONS") note = "That place matches more than one city — add the state (for example “Springfield, IL”).";
      else note = r.status === 401 || r.status === 403 ? "Careerjet didn't accept the key." : "";
    } catch (e) { note = scrub((e as Error).message, CJ).slice(0, 80); }
  }
  if (gate && gate.key && jobs.length < 15) {
    const p = new URLSearchParams({ app_id: gate.user || "", app_key: gate.key, where: loc, distance: String(Math.round(radius * 1.609)), results_per_page: "40", sort_by: sort, "content-type": "application/json" });
    if (q) p.set("what", q);
    if (hours === "p") p.set("part_time", "1"); else if (hours === "f") p.set("full_time", "1");
    try {
      const r = await d.fetch(`https://api.adzuna.com/v1/api/jobs/us/search/${page}?${p}`, { headers: { accept: "application/json" } });
      const j = await r.json().catch(() => null);
      if (r.ok && j && Array.isArray(j.results)) {
        const seen = new Set(jobs.map((x) => (x.title + "|" + x.company).toLowerCase()));
        for (const x of j.results.map(azNorm)) { const k = (x.title + "|" + x.company).toLowerCase(); if (x.title && x.url && !seen.has(k)) { seen.add(k); jobs.push(x); } }
        total += Number(j.count) || 0; sources.push("Adzuna");
      }
    } catch { /* fall through */ }
  }
  if (!sources.length) return bad(note || (CJ ? "The job services didn't answer. Try again." : "Job search isn't set up yet."), "upstream", 502);
  if (sources.length > 1 && sort === "date") jobs.sort((a, z) => String(z.posted || "").localeCompare(String(a.posted || "")));
  const body = { data: { jobs, total: Math.max(total, jobs.length), place: loc, radius, page, sources, note } };
  await d.cachePut(ck, body, 2 * 3600);
  return out(200, { ok: true, ...body, cached: false });
}

// @ts-ignore
if (typeof Deno !== "undefined") {
  // @ts-ignore
  const { createClient } = await import("jsr:@supabase/supabase-js@2");
  // @ts-ignore
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const deps = {
    rpc: (fn: string, args: Json) => admin.rpc(fn, args),
    cacheGet: async (k: string) => { const r = await admin.from("api_cache").select("value").eq("key", k).gt("expires_at", new Date().toISOString()).maybeSingle(); return r.data ? r.data.value : null; },
    cachePut: async (k: string, v: Json, ttl: number) => { await admin.from("api_cache").upsert({ key: k, value: v, expires_at: new Date(Date.now() + ttl * 1000).toISOString() }); },
    // @ts-ignore
    env: (k: string) => Deno.env.get(k),
    fetch,
  };
  // @ts-ignore
  Deno.serve((req: Request) => handler(req, deps));
}
