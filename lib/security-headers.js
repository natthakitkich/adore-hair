// Existing inline style attributes/JS style assignments require unsafe-inline for styles only.
// All executable scripts are same-origin files. No unsafe-inline or unsafe-eval for scripts.
export function securityHeaders(https) {
  return {
    'X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'same-origin',
    'X-Frame-Options':'DENY',
    'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy':[
      "default-src 'self'","script-src 'self'","style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com","img-src 'self' data:","connect-src 'self'",
      "object-src 'none'","base-uri 'none'","frame-ancestors 'none'","form-action 'self'"
    ].join('; '),
    ...(https?{'Strict-Transport-Security':'max-age=86400'}:{})
  };
}
