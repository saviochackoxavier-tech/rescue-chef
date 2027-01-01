# Security

## Model
Static, client-side app: no server code, database, accounts or secrets. Data stays in the browser apart from direct API and asset requests.

## Safeguards
- `el()` adds API and user text as text, not parsed HTML.
- `safeUrl()` in `recipes.js` allows only `http(s)` URLs for recipe photos and links; external links use `noopener noreferrer`.
- Request parameters are encoded.
- Cache purges touch only `rc:v1:`; `rc:saved` is separate. This is organisation, not a security boundary: any script on the same origin can read both.

## Known limits
- No Content Security Policy.
- The Tailwind CDN script runs without Subresource Integrity. For production, build the CSS and host it yourself.

## Reporting a vulnerability
Report privately to the repository maintainer (for example, through GitHub private vulnerability reporting if enabled). Include steps to reproduce and impact. Do not post exploit details in a public issue. No response time is guaranteed.
