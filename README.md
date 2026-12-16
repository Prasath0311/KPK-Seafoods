# K.P.K Sea Foods / MarinaMarket Fish Market (React + Node + Supabase PostgreSQL)

Full-stack **Supabase PostgreSQL + Express + React + Node.js** storefront and admin console for **K.P.K Sea Foods / MarinaMarket Fish Market**, preserving the complete coastal design, 3D animations, Finley fish chatbot, desktop smiling fish cursor, and end-to-end ordering, profile tracking, and admin management workflows.

## Architecture

- **`client/`**: Vite + React 18 + React Router + Bootstrap 5 frontend (`http://localhost:5173`)
  - Routes: `/home` (`/`), `/shop`, `/categories`, `/about`, `/blog`, `/contact`, `/product`, `/checkout`, `/login` (`/profile`), `/admin`
  - Persistent Cart & Wishlist, Jumping Prawn cart animation, Finley Fish Assistant, Desktop Smiling Fish Cursor, 3D tilt cards, Member Profile with live 4-stage order tracking & reorder, and live storefront sync
- **`server/`**: Node.js + Express + `pg` (Supabase PostgreSQL) + Multer + JWT backend (`http://localhost:5000`)
  - PostgreSQL tables (auto-created & seeded on startup): `brand_settings`, `categories`, `products`, `varieties`, `orders`, `reviews`, `blog_posts`, `users`, `inquiries`
  - Media uploads (`server/uploads/` via Multer) for category images, up to 3 product images, and 1 product video

## Quick Start

1. **Install all dependencies**
   ```bash
   npm run install:all
   ```

2. **Database configuration**
   Configured via `DATABASE_URL` in `.env` (using your Supabase PostgreSQL pooler connection string). Tables are created and seeded automatically on server startup.

3. **Run in development mode (React + Express + Supabase DB)**
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:5000/api`

4. **Build and run in production mode**
   ```bash
   npm run build
   npm start
   ```

5. **Re-seed default data anytime**
   ```bash
   npm run seed
   ```

## Demo Credentials

- **Admin Portal (`/admin`)**: `admin@kpkseafoods.in` / passcode `kpkadmin` or `1234` (or **1-Click Demo Login**)
- **Member Login (`/login`)**:
  - Demo account: `priya.sundar@gmail.com` / `marina123`
  - Mobile OTP mode: any mobile number + OTP `1234`
- **Checkout Promo Code**: `FRESH10` (10% off)
