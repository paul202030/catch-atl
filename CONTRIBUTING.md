# Contributing to Catch ATL

Thank you for helping make Atlanta transit easier to navigate! Catch ATL is designed so **both coders and non-coders** can improve it safely.

## Quick ways to help

1. **Confirm East–West (Blue Line `1xx`) CQ400 train IDs:**
   - Open an issue using the **Spot a New CQ400 Train** template with the train ID, line, and date spotted.
   - Or submit a PR updating [`public/data/cq400.json`](public/data/cq400.json).
2. **Add a scenic daylight detour or dated neighborhood event:**
   - Use the **Add a Detour Place** issue template or generate a valid JSON entry using [`docs/PROMPT-CONTRIBUTING.md`](docs/PROMPT-CONTRIBUTING.md).
3. **Improve the app, widgets, or docs:**
   - Keep runtime dependencies at **zero**.
   - Never use MARTA logos or trademarked marks.
   - Never commit API keys or secrets (`.env` and `.dev.vars` are gitignored).
   - Run `npm test` before opening a pull request.

## Local test check

```bash
npm test
npm run validate:data
```
