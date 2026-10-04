# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview
Diwan is a university scheduling and advising system. It manages course catalogues, course offerings, and student schedules. The system supports two primary student workflows:
- **Normal Students**: Assigned to standard schedule templates with a mechanism for whole-schedule swaps.
- **Advising Students**: Require personalized schedules created by Advisors/Coordinators, involving mandatory course selection, credit-hour allowance management, extra-hour requests (with payment processing), and graduation planning.

## Architecture & Structure
- `docs/`: Contains the core specifications of the system.
 - `functional_requirements.md`: Detailed list of all system requirements, including user roles (Student, Advisor, Coordinator, Administrator) and their specific actions.
 - `non-functional_requirements.md`: System constraints and quality attributes.
 - `MET_and_DMET_curriculum.md`: Curriculum details for the MET and DMET majors.
 - `ACL Course Information.md`: Course rules, deadlines and grading.
- `server/`: Express + Mongoose API (ES modules).

## Development Commands
From `server/` (copy `.env.example` to `.env` first):
- `npm install`: install dependencies.
- `npm run dev`: start the API with auto-reload (nodemon).
- `npm start`: start the API.

## Development Standards
All code changes must strictly adhere to the conventions defined in `PROJECT_CONVENTIONS.md`. This includes:
- Git branching and commit message formats.
- MERN stack naming conventions and project structure.
- Quality and security standards.
Always reference `PROJECT_CONVENTIONS.md` before suggesting or implementing code changes.

## Key Domain Concepts
- **Workflow Statuses**: System-calculated states for students (e.g., `Ready for Student Review`, `Pending Approval`, `Processed`).
- **Course Offering**: A specific instance of a catalogue course in a term, consisting of lecture, tutorial, and lab slots.
- **Credit Hour Allowance**: Rules governing how many hours a student can register for based on their semester and academic standing (e.g., probation).
- **Extra Hours**: A process for requesting additional credit hours, requiring Coordinator approval and financial settlement (via wallet or payment gateway).
- **Graduation Plan**: A long-term mapping of remaining courses to future terms, submitted by Advisors and approved by Coordinators.
