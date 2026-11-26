# Project Context & Live Sync Rules (React + Backend App)

## Mandatory Context Rules (Read Before Every Task)
1. **Never rely on chat memory for file contents.** Always read the target files directly from disk before editing or answering questions about them.
2. **Detect manual edits first:** Before starting any task, run git status and git diff to see what changed since the last step.
3. **Verify after every change:** After editing any file, run npm run build to confirm zero syntax or build errors.
4. **Keep this map updated:** Whenever you create, rename, or delete a file in src/ or backend/, update the Project Structure section below before finishing.

## Project Structure
- Frontend: src/ (Vite + React)
- Backend: backend/ and backend_rules/
- (Run /init inside OpenCode once to auto-fill the full file tree here)

## Key Commands
- Check changes: git status --short && git diff
- Build check: npm run build
