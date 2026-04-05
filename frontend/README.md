# Third Places — Frontend

React + TypeScript single-page application built with [Vite](https://vite.dev/).

## Prerequisites

- Node.js ≥ 18
- npm ≥ 9

## Getting Started

```bash
npm install
npm run dev        # Start dev server → http://localhost:5173
```

## Available Scripts

| Command           | Description                          |
| ----------------- | ------------------------------------ |
| `npm run dev`     | Start development server with HMR    |
| `npm run build`   | Production build to `dist/`          |
| `npm run preview` | Preview the production build locally |
| `npm run lint`    | Run ESLint                           |

## Project Structure

```
src/
├── main.tsx         Application entry point
├── App.tsx          Root component & routing
├── assets/          Static assets (images, fonts)
├── components/      Reusable UI components
├── pages/           Page-level components
├── services/        API client functions
├── types/           TypeScript type definitions
└── utils/           Utility / helper functions
```

## Pages

| Route          | Component          | Description                                      |
| -------------- | ------------------ | ------------------------------------------------ |
| `/`            | `HomePage`         | Hero, suburb search, "What is a Third Place?"    |
| `/places`      | `PlacesPage`       | Interactive map with filters & amenity overlays  |
| `/events`      | `EventsPage`       | Community events feed                            |
| `/ai-planner`  | `AIPlannerPage`    | Mood-based place & event recommendations         |

## Environment Variables

Create a `.env` file in this directory (or set variables in your shell):

```env
VITE_API_URL=http://localhost:8000
```

## Deployment

The production build generates static files in `dist/`. Deploy to **AWS S3 + CloudFront**:

```bash
npm run build
aws s3 sync dist/ s3://your-bucket-name --delete
```
