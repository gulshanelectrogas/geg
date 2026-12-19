# Gulshan ElectroGas & Sanitary Store - Website

One-page online catalogue with private admin panel.

- Website: `index.html`
- Admin (owner only): `admin.html`
- Backend: Supabase (database + login + image storage)
- Hosting: GitHub Pages (free)

## Publish on GitHub Pages
1. GitHub -> New repository -> name: `gulshan-ecommerce` -> Public -> Create.
2. Upload ALL files and folders from this ZIP (index.html, admin.html, style.css, app.js, admin.js, config.js, .nojekyll, assets folder).
3. Settings -> Pages -> Deploy from a branch -> `main` -> `/ (root)` -> Save.
4. After 1-2 minutes:
   - Website: https://YOUR-USERNAME.github.io/gulshan-ecommerce/
   - Admin:   https://YOUR-USERNAME.github.io/gulshan-ecommerce/admin.html

## First steps in Admin
1. Login with the owner email/password created in Supabase.
2. Settings: upload logo, check WhatsApp number, add Facebook / Instagram / TikTok / Maps links.
3. Categories: add your categories (Fans, Lighting, Cables, Geysers, Pipes...).
4. Slideshow: add banner images (1600 x 600 px).
5. Products: add products with photos. They appear on the website immediately.

## Security
- `config.js` only contains the public (publishable) Supabase key. This is safe.
- Only the owner account can add/edit/delete (enforced by Supabase Row Level Security).
- NEVER put the `service_role` or `secret` key in any file.
