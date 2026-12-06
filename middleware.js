// Vercel Routing Middleware: password-protects client previews under /clients/.
// Username is the client folder name (e.g. "cobra"). The password is checked
// against CLIENT_PREVIEW_PASSWORD if that Vercel env var is set, otherwise
// against the salted PBKDF2 hash below (the repo is public, so never put a
// plain password here). To change it, generate a new salt + hash:
//   node -e 'const c=require("crypto"),s=c.randomBytes(16);console.log(s.toString("hex"),c.pbkdf2Sync(process.argv[1],s,100000,32,"sha256").toString("hex"))' 'NewPassword'
// The rest of the site is untouched.

export const config = { matcher: ['/clients', '/clients/:path*'] };

const PW_SALT = '64d0b4662a28c9199a5d7e5f5bf75149';
const PW_HASH = 'ab8d9c235b4d10b088b7fb99e54ae970507aa9dbff999eef5660e5dd94557bfd';
const PW_ITERATIONS = 100000;

const verified = new Set(); // auth headers already checked in this instance

function refuse() {
  return new Response('Login required.', {
    status: 401,
    headers: {
      'WWW-Authenticate': 'Basic realm="MONARO8 client preview", charset="UTF-8"',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}

function same(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const unhex = s => new Uint8Array(s.match(/../g).map(h => parseInt(h, 16)));

async function passwordOk(pass) {
  const envPw = process.env.CLIENT_PREVIEW_PASSWORD;
  if (envPw) return same(pass, envPw);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unhex(PW_SALT), iterations: PW_ITERATIONS }, key, 256);
  return same(hex(bits), PW_HASH);
}

// Link-preview fetchers (iMessage, WhatsApp, Slack, Facebook, LinkedIn...) can't log in,
// so they get a generic MONARO8 card: no client name, nothing from behind the login.
const PREVIEW_BOTS = /facebookexternalhit|Facebot|Twitterbot|Slackbot|WhatsApp|TelegramBot|LinkedInBot|Discordbot|SkypeUriPreview|Teams|Google-PageRenderer|Embedly|redditbot|Pinterest|Applebot/i;

function shareCard(url) {
  const title = 'A private preview from MONARO8';
  const desc = 'Early work prepared for you. Open the link and log in with the details we sent you.';
  const img = 'https://monaro8.com.au/og/preview.png';
  return new Response(`<!DOCTYPE html><html lang="en-AU"><head><meta charset="utf-8">
<title>${title}</title><meta name="robots" content="noindex, nofollow">
<meta name="description" content="${desc}">
<meta property="og:type" content="website"><meta property="og:site_name" content="MONARO8">
<meta property="og:title" content="${title}"><meta property="og:description" content="${desc}">
<meta property="og:url" content="${url}"><meta property="og:image" content="${img}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${desc}"><meta name="twitter:image" content="${img}">
<link rel="icon" href="/favicon.svg"></head><body></body></html>`, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
  });
}

export default async function middleware(request) {
  const url = new URL(request.url);
  const client = url.pathname.split('/')[2] || '';
  const header = request.headers.get('authorization') || '';
  if (!header && PREVIEW_BOTS.test(request.headers.get('user-agent') || '')) return shareCard(url.origin + url.pathname);
  if (!client || !header.startsWith('Basic ')) return refuse();

  const cacheKey = client.toLowerCase() + ' ' + header;
  if (verified.has(cacheKey)) return; // let the request through

  let decoded = '';
  try { decoded = atob(header.slice(6)); } catch { return refuse(); }
  const colon = decoded.indexOf(':');
  if (colon < 0) return refuse();
  const user = decoded.slice(0, colon).trim().toLowerCase();
  const pass = decoded.slice(colon + 1);

  if (user === client.toLowerCase() && await passwordOk(pass)) {
    if (verified.size > 500) verified.clear();
    verified.add(cacheKey);
    return; // let the request through
  }
  return refuse();
}
