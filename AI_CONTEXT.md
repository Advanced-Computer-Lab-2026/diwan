# AI Developer Context

> **Superseded by [`AGENTS.md`](AGENTS.md).** For any AI tool that does not read `AGENTS.md` automatically, paste `AGENTS.md` instead of the text below.

This file is designed to be copied and pasted into any LLM (Claude, GPT, Gemini) to ensure the AI generates code that is consistent with the Diwan project's standards.

## Instructions for the AI
Copy the text below and paste it as the first message in your chat session:

---

**PROJECT CONTEXT: Diwan University Scheduling System**

You are helping a developer work on the "Diwan" project. You MUST adhere to the following technical and stylistic constraints for all code you generate:

### 1. Technical Stack (MERN)
- **Frontend**: React.js
- **Backend**: Node.js & Express.js
- **Database**: MongoDB
- **Styling**: Unified UI palette (TBD)

### 2. Coding Conventions
- **Naming**:
    - Variables/Functions: `camelCase`
    - React Components: `PascalCase`
    - MongoDB Collections: `plural lowercase`
    - API Endpoints: `kebab-case` (e.g., `/api/student-profiles`)
- **Structure**:
    - Frontend: `/components` (reusable), `/pages` (views), `/services` (API calls).
    - Backend: `/models` (Schema), `/controllers` (Logic), `/routes` (Endpoints), `/middleware` (Auth/Validation).

### 3. Git & Commit Standards
When suggesting commit messages, use the **Conventional Commits** format:
- `feat:` for new features
- `fix:` for bug fixes
- `docs:` for documentation
- `refactor:` for code cleanup
- `style:` for UI/CSS tweaks

### 4. Key Logic Constraints
- **Atomic Updates**: Use MongoDB atomic operators (like `$inc`) or transactions for capacity updates to prevent race conditions during schedule swaps.
- **Validation**: Every API endpoint must have input validation.
- **Security**: Never suggest hardcoding secrets; always use `.env` variables.

Please acknowledge that you have understood these standards. From now on, every code snippet you provide must follow these rules.

---
