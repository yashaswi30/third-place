# Third Places — Frontend

React + TypeScript single-page application built with [Vite](https://vite.dev/).

## Tech Stack

| Category         | Library                                                   |
| ---------------- | --------------------------------------------------------- |
| Framework        | React 19, TypeScript 5.9, Vite 8                          |
| Styling          | Tailwind CSS 4                                            |
| Routing          | React Router 7                                            |
| Data Fetching    | TanStack Query v5 (server state cache)                    |
| HTTP Client      | Ky (lightweight `fetch` wrapper)                          |
| Carousel         | Embla Carousel + Autoplay plugin                          |
| Animations       | Motion (formerly Framer Motion) — scroll-linked parallax  |
| Maps             | react-leaflet + OpenStreetMap tiles                       |
| Notifications    | Sonner (toast notifications)                              |
| Loading States   | react-loading-skeleton                                    |
| Testing          | Vitest + React Testing Library + @testing-library/jest-dom|

## Prerequisites

- Node.js ≥ 18
- npm ≥ 9

## Getting Started

```bash
npm install
cp .env.example .env.development   # or edit the existing one
npm run dev                         # → http://localhost:5173
```

## Available Scripts

| Command              | Description                            |
| -------------------- | -------------------------------------- |
| `npm run dev`        | Start development server with HMR      |
| `npm run build`      | TypeScript check + production build    |
| `npm run preview`    | Preview the production build locally   |
| `npm run lint`       | Run ESLint                             |
| `npm run test`       | Run Vitest (single run)                |
| `npm run test:watch` | Run Vitest in watch mode               |
| `npm run typecheck`  | TypeScript type check (`tsc --noEmit`) |

## Project Structure

```
src/
├── main.tsx                  Application entry point (QueryClientProvider + Toaster)
├── App.tsx                   Root component & routing
├── App.css                   App-level style overrides
├── index.css                 Tailwind imports + custom animations
├── lib/
│   ├── api-client.ts         Ky instance (VITE_API_URL, retry, timeout)
│   └── api.ts                Typed endpoint methods (7 endpoints)
├── types/
│   └── api.ts                TypeScript interfaces (mirrors backend Pydantic schemas)
├── queries/
│   └── places.ts             TanStack Query option factories (queryOptions)
├── components/
│   ├── Navbar.tsx             Fixed nav bar with scroll-aware styling
│   ├── LandingHero.tsx        Hero section with Motion parallax
│   ├── PlaceCarousel.tsx      Embla-powered carousel of popular places
│   └── Footer.tsx             Site-wide footer
├── pages/
│   ├── Home.tsx               Homepage (Hero + Carousel + Philosophy)
│   └── Places.tsx             Explore page (map + filtered sidebar)
├── test/
│   └── setup.ts               Vitest setup (@testing-library/jest-dom)
└── assets/                    Static images (JPG, PNG, SVG)
```

## Pages

| Route     | Component | Description                                         |
| --------- | --------- | --------------------------------------------------- |
| `/`       | `Home`    | Hero with suburb search, popular carousel, philosophy cards |
| `/places` | `Places`  | Interactive Leaflet map with category filters, paginated place list, map markers |

> **Events** and **AI Planner** pages are planned for future iterations and currently display as "Coming Soon" in the navigation.

## Environment Variables

This project uses Vite's built-in env variable system. Vite automatically loads the correct `.env` file based on the current mode:

| File                 | Loaded When                              |
| -------------------- | ---------------------------------------- |
| `.env.development`   | `npm run dev` (auto-loaded by Vite)      |
| `.env.production`    | `npm run build` (auto-loaded by Vite)    |
| `.env.local`         | Always loaded, overrides others (gitignored) |
| `.env.example`       | Template for developer onboarding        |

| Variable         | Description                      | Default                   |
| ---------------- | -------------------------------- | ------------------------- |
| `VITE_API_URL`   | Backend API base URL             | `http://localhost:8000`   |

### Switching the API Base URL

**Local development** — point at the Python backend running on your machine:

```bash
# .env.development
VITE_API_URL=http://localhost:8000
```

**Custom port** — if the backend is running on a different port:

```bash
# .env.development
VITE_API_URL=http://localhost:3000
```

**Production build** — point at the deployed API Gateway endpoint:

```bash
# .env.production
VITE_API_URL=https://abc123.execute-api.ap-southeast-4.amazonaws.com
```

**One-off override** — set the variable inline without editing files:

```bash
VITE_API_URL=https://staging-api.example.com npm run dev
```

> All API calls flow through `src/lib/api-client.ts`, which reads `VITE_API_URL` once at startup via `import.meta.env.VITE_API_URL`. No other file references the base URL directly.

## API Integration

The frontend communicates with the backend through a centralized API layer:

```
src/lib/api-client.ts  →  Ky instance (VITE_API_URL prefix, retry, timeout)
src/lib/api.ts         →  Typed methods per endpoint
src/queries/places.ts  →  TanStack Query options (caching, staleTime)
```

All API types in `src/types/api.ts` mirror the backend Pydantic schemas. See [`backend/API.md`](../backend/API.md) for endpoint documentation.

## Deployment

The production build generates static files in `dist/`. Deploy to **AWS S3 + CloudFront**:

```bash
npm run build
aws s3 sync dist/ s3://your-bucket-name --delete
```
