import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '../..');

function readPublic(rel: string): string {
  return fs.readFileSync(path.join(ROOT, 'public', rel), 'utf-8');
}

test('robots.txt is valid plain-text RFC 9309 with Sitemap and private route disallows', () => {
  const txt = readPublic('robots.txt');
  assert.ok(!/<html|<!doctype/i.test(txt), 'robots.txt must never contain HTML');
  assert.match(txt, /^User-agent:\s*\*/m);
  assert.match(txt, /^Allow:\s*\/$/m);
  assert.match(txt, /^Disallow:\s*\/api\//m);
  assert.match(txt, /^Disallow:\s*\/settings/m);
  assert.match(txt, /^Disallow:\s*\/memory/m);
  assert.match(txt, /^Sitemap:\s*https:\/\/nightangle\.onrender\.com\/sitemap\.xml$/m);
});

test('sitemap.xml is valid XML exposing only public landing page', () => {
  const xml = readPublic('sitemap.xml');
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.match(xml, /<loc>https:\/\/nightangle\.onrender\.com\/<\/loc>/);
  assert.ok(!/\/(api|settings|memory|mail|exams|notes|planner|plugins|today)</.test(xml));
});

test('llms.txt is valid plain-text without private emails or API secrets', () => {
  const txt = readPublic('llms.txt');
  assert.ok(!/<html|<!doctype/i.test(txt), 'llms.txt must never contain HTML');
  assert.match(txt, /^# Nightangle/m);
  assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(txt), 'must not contain API keys');
  assert.ok(!/@gmail\.com/i.test(txt), 'must not expose personal Gmail addresses');
  assert.ok(!/\/api\/(ai|auth|plugins)\//i.test(txt), 'must not expose private API endpoints');
});

test('ard.json conforms strictly to Agentic Resource Discovery schema', () => {
  const raw = readPublic('.well-known/ard.json');
  const doc = JSON.parse(raw) as {
    entries?: Array<{
      identifier?: string;
      displayName?: string;
      type?: string;
      url?: string;
      data?: unknown;
      representativeQueries?: string[];
      publisher?: { identifier?: string; displayName?: string };
    }>;
  };
  assert.ok(Array.isArray(doc.entries) && doc.entries.length > 0, 'entries array is required');
  for (const entry of doc.entries) {
    assert.match(entry.identifier || '', /^urn:air:[a-z0-9.-]+:[a-z0-9-]+:[a-z0-9-]+$/i);
    assert.ok(entry.displayName && entry.displayName.length > 2);
    assert.ok(entry.type && entry.type.includes('/'));
    const hasUrl = typeof entry.url === 'string' && entry.url.length > 0;
    const hasData = entry.data !== undefined && entry.data !== null;
    assert.ok(hasUrl !== hasData, `entry ${entry.identifier} must set url OR data (mutually exclusive)`);
    assert.ok(
      Array.isArray(entry.representativeQueries) && entry.representativeQueries.length >= 2,
      `entry ${entry.identifier} should include 2-5 representativeQueries`
    );
  }
  assert.ok(!/@gmail\.com/i.test(raw), 'ard.json must not expose personal emails');
  assert.ok(!/\/api\/(ai|auth|plugins)\//i.test(raw), 'ard.json must not expose private endpoints');
});

test('index.html has canonical, og:url, JSON-LD, robots meta, and non-blocking fonts', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
  assert.match(html, /<link rel="canonical" href="https:\/\/nightangle\.onrender\.com\/"\s*\/>/);
  assert.match(html, /<meta property="og:url" content="https:\/\/nightangle\.onrender\.com\/"\s*\/>/);
  assert.match(html, /<meta name="robots" content="index, follow"\s*\/>/);
  assert.match(html, /application\/ld\+json/);
  assert.match(html, /media="print"/);
  assert.ok(!/@gmail\.com/i.test(html), 'index.html must not contain personal emails');
});
