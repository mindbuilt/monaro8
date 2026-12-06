// Vercel Routing Middleware: password-protects client previews under /clients/.
// Username is the client folder name (e.g. "cobra"); the password comes from the
// CLIENT_PREVIEW_PASSWORD environment variable in Vercel. With no password set,
// everyone is refused (fails closed). The rest of the site is untouched.

export const config = { matcher: ['/clients', '/clients/:path*'] };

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

export default function middleware(request) {
  const password = process.env.CLIENT_PREVIEW_PASSWORD;
  if (!password) return refuse();

  const client = new URL(request.url).pathname.split('/')[2] || '';
  const header = request.headers.get('authorization') || '';
  if (!client || !header.startsWith('Basic ')) return refuse();

  let decoded = '';
  try { decoded = atob(header.slice(6)); } catch { return refuse(); }
  const colon = decoded.indexOf(':');
  if (colon < 0) return refuse();
  const user = decoded.slice(0, colon).trim().toLowerCase();
  const pass = decoded.slice(colon + 1);

  if (user === client.toLowerCase() && same(pass, password)) return; // let the request through
  return refuse();
}
