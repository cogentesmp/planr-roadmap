#!/usr/bin/env node
// Build planr-activities.json from the PLANR project board (issues = source of truth).
// Env: GH_TOKEN / GITHUB_TOKEN  (needs Projects:read + Issues:read on cogentesmp/agsteward)
//      PLANR_PASSPHRASE (optional) — if set, also writes the encrypted planr-activities.enc
import { writeFileSync } from "node:fs";
import { webcrypto as crypto } from "node:crypto";

const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
if (!TOKEN) { console.error("Missing GH_TOKEN/GITHUB_TOKEN"); process.exit(1); }
const PROJECT_ID = "PVT_kwDOBTIPpc4AzoBZ";        // cogentesmp PLANR project
const TASK_RE = /^(T\d+\.\d+[a-z]?)\s*[—-]\s*(.+)$/; // "T1.1a — Title"
// board column  ->  app status label
const STATUS_MAP = {
  "Blocked": "on hold",
  "Todo": "scheduled",
  "In Progress": "in progress",
  "Ready for Review": "pending review",
  "Done": "completed",
};

async function gql(query, variables) {
  const r = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { authorization: `bearer ${TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json();
  if (j.errors) {
    // The PLANR board holds issues from other repos this token can't read; GitHub
    // returns those nodes as null alongside FORBIDDEN errors. Proceed with what we can
    // see (our roadmap issues live in agsteward) and only fail if nothing came back.
    const onlyForbidden = j.errors.every(e => e.type === "FORBIDDEN");
    if (j.data && onlyForbidden) {
      console.warn(`GraphQL: skipped ${j.errors.length} inaccessible item(s) (other repos)`);
      return j.data;
    }
    throw new Error(JSON.stringify(j.errors));
  }
  return j.data;
}

// ---- pull every project item (paginated) ----
const Q = `query($id:ID!,$cursor:String){ node(id:$id){ ... on ProjectV2 {
  items(first:100, after:$cursor){ pageInfo{ hasNextPage endCursor }
    nodes{
      fieldValueByName(name:"Status"){ ... on ProjectV2ItemFieldSingleSelectValue { name } }
      content{ ... on Issue {
        number title body url state
        labels(first:20){ nodes{ name } }
        issueFieldValues(first:20){ nodes{
          ... on IssueFieldDateValue { value field{ ... on IssueFieldDate { name } } }
          ... on IssueFieldSingleSelectValue { value field{ ... on IssueFieldSingleSelect { name } } }
        } }
      } }
    } } } } }`;

const items = [];
let cursor = null;
do {
  const d = await gql(Q, { id: PROJECT_ID, cursor });
  const page = d.node.items;
  items.push(...page.nodes);
  cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
} while (cursor);

// ---- body parsing helpers ----
function section(body, heading) {
  const re = new RegExp(`^##\\s+${heading}\\s*$([\\s\\S]*?)(?=^##\\s|<!--\\s*PLANR:BEGIN|(?![\\s\\S]))`, "im");
  const m = body.match(re);
  return m ? m[1].trim() : "";
}
function planrBlock(body) {
  const m = body.match(/```planr\s*([\s\S]*?)```/);
  const out = {};
  if (!m) return out;
  for (const line of m[1].split("\n")) {
    const mm = line.replace(/#.*$/, "").match(/^\s*([A-Za-z]+)\s*:\s*(.+?)\s*$/);
    if (!mm) continue;
    let [, k, v] = mm;
    if (/^\[.*\]$/.test(v)) v = v.slice(1,-1).split(",").map(s=>s.trim()).filter(Boolean);
    else if (/^(true|false)$/i.test(v)) v = /true/i.test(v);
    else if (/^-?\d+(\.\d+)?$/.test(v)) v = Number(v);
    else if (/^(none|null)$/i.test(v)) v = null;
    out[k] = v;
  }
  return out;
}

// ---- assemble activities ----
const activities = [];
for (const it of items) {
  const c = it.content;
  if (!c || !c.title) continue;
  const m = c.title.match(TASK_RE);
  const tierLabel = (c.labels.nodes.find(l => /^Tier\s+[123]$/i.test(l.name)) || {}).name;
  const maintenance = c.labels.nodes.some(l => /^Maintenance$/i.test(l.name));
  const boardStatus = it.fieldValueByName?.name || null;
  const body = c.body || "";
  const pb = planrBlock(body);
  const matchesOriginalRules = Boolean(m) && pb.include !== false;
  const matchesAdditionalRule = maintenance && boardStatus === "In Progress";
  if (!matchesOriginalRules && !matchesAdditionalRule) continue;
  const id = m ? m[1] : `#${c.number}`;
  const title = m ? m[2].trim() : c.title.trim();
  // Closed issues are completed regardless of closure reason or a stale board column.
  const status = c.state === "CLOSED" ? "completed" : STATUS_MAP[boardStatus] || "on hold";
  // Native Feature date fields drive the timeline. Fall back to the planr block's startDate.
  const issueFields = {};
  for (const fv of (c.issueFieldValues?.nodes || [])) {
    if (fv && fv.field && fv.field.name && fv.value) issueFields[fv.field.name] = fv.value;
  }
  const startDate = issueFields["Start date"]?.slice(0, 10) || null;
  const endDate = issueFields["Target date"]?.slice(0, 10) || null;
  const effort = issueFields["Effort"] || null;
  activities.push({
    id,
    tier: tierLabel ? Number(tierLabel.replace(/\D/g, "")) : null,
    maintenance,
    days: pb.days ?? null,
    effort,
    title,
    description: section(body, "Description"),
    completionCriteria: section(body, "Completion criteria"),
    githubIssue: c.url,
    risk: section(body, "Risk"),
    include: matchesAdditionalRule ? true : (pb.include ?? true),
    dependsOn: pb.dependsOn ?? [],
    externalDependencies: section(body, "External dependencies").replace(/^none$/i, ""),
    startDate,
    endDate,
    status,
    _issue: c.number,
  });
}
activities.sort((a,b) => a.id.localeCompare(b.id, undefined, { numeric:true }));

// ---- build-time validation ----
if (!activities.length) {
  console.error("ERROR: no project issues matched the tracker rules. Aborting so we don't publish empty data.");
  process.exit(1);
}
const missingDates = activities.filter(a =>
  (a.status === "scheduled" || a.status === "in progress" || a.status === "pending review" || a.status === "completed") && !a.startDate);
if (missingDates.length) {
  console.warn(`⚠ ${missingDates.length} task(s) missing a Start date — To do tasks will be projected; other tracked statuses remain unplaced: ${missingDates.map(a => a.id).join(", ")}`);
}
const badDeps = activities.filter(a => (a.dependsOn || []).some(d => !activities.find(x => x.id === d)));
if (badDeps.length) {
  console.warn(`⚠ task(s) with dependsOn pointing at unknown IDs: ${badDeps.map(a => `${a.id}→[${a.dependsOn.join(",")}]`).join("; ")}`);
}
const missingEffort = activities.filter(a => !a.effort);
if (missingEffort.length) {
  console.warn(`⚠ ${missingEffort.length} task(s) missing the Effort issue field: ${missingEffort.map(a => a.id).join(", ")}`);
}

const json = { generatedAt: new Date().toISOString(), activities };
writeFileSync(new URL("../planr-activities.json", import.meta.url), JSON.stringify(json, null, 2));
console.log(`Wrote planr-activities.json — ${activities.length} tasks`);
for (const a of activities) console.log(`  ${a.id.padEnd(6)} #${a._issue}  ${a.status.padEnd(12)} days=${a.days ?? "?"}  ${a.title.slice(0,40)}`);

// ---- optional encryption (AES-GCM, PBKDF2) matching the in-page decryptor ----
if (process.env.PLANR_PASSPHRASE) {
  const passphrase = process.env.PLANR_PASSPHRASE.trim();   // tolerate stray newline/space in the secret
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const keyMat = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name:"PBKDF2", salt, iterations:250000, hash:"SHA-256" },
    keyMat, { name:"AES-GCM", length:256 }, false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name:"AES-GCM", iv }, key, enc.encode(JSON.stringify(json))));
  const b64 = b => Buffer.from(b).toString("base64");
  writeFileSync(new URL("../planr-activities.enc", import.meta.url),
    JSON.stringify({ v:1, kdf:"PBKDF2-SHA256", iterations:250000, salt:b64(salt), iv:b64(iv), ct:b64(ct) }));
  console.log("Wrote planr-activities.enc (encrypted)");
}
