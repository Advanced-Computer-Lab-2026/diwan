# Contributing to Diwan

This document outlines the technical and collaborative standards for the Diwan project. Adhering to these conventions is critical for project maintainability and to ensure all team members meet the course's GitHub contribution requirements.

## 🛠 Technical Stack
- **Frontend**: React.js with Vite, JavaScript, plain CSS design tokens (no UI library)
- **Backend**: Node.js & Express.js
- **Database**: MongoDB
- **API Testing**: automated tests (`node:test`, Vitest) plus Postman collections in `postman/`
- **AI-written code**: follows `AGENTS.md` and starts from `docs/ai-templates.md`

---

## 🌿 Git & GitHub Workflow
To avoid merge conflicts and satisfy course grading criteria, we follow a strict branching and commit strategy.

### 1. Branching Strategy
- `main`: The stable submission branch. `staging` is merged into it once per Sprint, before the deadline. **No direct commits allowed.**
- `staging`: The development/integration branch. All feature, fix and docs branches are created from it and merged back into it.
- `Reports`: Dedicated branch for all weekly Scrum reports.
- `feature/feature-name`: Use this for every new requirement or bug fix (e.g., `feature/user-auth`, `fix/capacity-bug`).
- `docs/topic-name`: Use this for updates to documentation and requirements.

### 2. The Commit Standard
"Meaningless" commits (e.g., "fixed", "update", ".") are prohibited. Use the **Conventional Commits** format:
- `feat:` (new feature for a requirement) $\rightarrow$ `feat: implement student login`
- `fix:` (bug fix) $\rightarrow$ `fix: resolve atomic capacity update race condition`
- `docs:` (documentation changes) $\rightarrow$ `docs: update functional requirements`
- `refactor:` (code cleanup without changing behavior) $\rightarrow$ `refactor: simplify auth middleware`
- `style:` (formatting, CSS, UI tweaks) $\rightarrow$ `style: update navbar colors`

### 3. Pull Request (PR) Process
1. Create your branch from an up-to-date `staging` and push it to GitHub.
2. Open a PR into `staging` (never directly into `main`).
3. **Review Required**: At least one other team member must review and approve the PR before merging.
4. **PR Description**: Clearly state which Requirement No. is being addressed and how to test the change.

---

## 💻 Coding Conventions

### 1. Naming Conventions
- **Variables & Functions**: `camelCase` (e.g., `calculateTotalHours`)
- **React Components**: `PascalCase` (e.g., `StudentProfile.jsx`)
- **MongoDB Collections**: `plural lowercase` (e.g., `users`, `courses`)
- **API Endpoints**: `kebab-case` (e.g., `/api/course-offerings`)
- **Files**: `kebab-case` (e.g., `auth-controller.js`)

### 2. Project Structure
- **Frontend**:
    - `/components`: Small, reusable UI elements.
    - `/pages`: Main route views.
    - `/services`: API integration and data fetching.
- **Backend**:
    - `/models`: MongoDB Schemas.
    - `/controllers`: Business logic for each route.
    - `/routes`: API endpoint definitions.
    - `/middleware`: Auth and validation logic.

### 3. Quality & Security
- **No Secrets**: Never commit `.env` files. Use `.env.example` to share required keys.
- **Validation**: All incoming API data must be validated before processing.
- **Consistency**: Use the shared design tokens and components (`client/src/styles/tokens.css`, `client/src/components/`) to ensure a unified look and feel.

---

## 🤝 Team Collaboration

### 1. The "Two-Hour" Rule
If you are blocked by a technical issue for more than **2 hours**, you must notify the team in the group chat. We solve problems together to meet deadlines.

### 2. Task Ownership
To avoid merge conflicts, claim your requirement on the project board before starting. Do not work on the same file as another member simultaneously without coordination.

### 3. Agile Discipline
- **Weekly Sync**: Attendance is mandatory for the weekly Scrum meeting.
- **Reporting**: The Scrum Master will handle the `Reports` branch updates based on meeting minutes.
- **Deadlines**: All code must be merged and stable a few days before the official Sprint deadline.
