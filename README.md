# StudyMind AI

## Build and deploy

Install dependencies and build the frontend with:

```sh
npm install
npm run build
```

For a Render Static Site, use `npm install && npm run build` as the build command
and `dist` as the publish directory. Add these variables to the Render service
environment before building:

| Variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | The Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | The Supabase publishable/anon key |

Vite embeds `VITE_` variables into the frontend at build time, so redeploy after
changing them. Use only the publishable/anon key in the browser; never expose a
Supabase service-role key. Configure `GEMINI_API_KEY` as a secret for the
Supabase AI Edge Function, not in Render's frontend environment.