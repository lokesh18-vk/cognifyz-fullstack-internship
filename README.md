# Cognifyz Full Stack Internship

This repository has my work for the Cognifyz Full Stack Development internship. I am building one Student Portal, and each task adds something new to it.

Tech used: Node.js, Express, EJS, Bootstrap, HTML, CSS, JavaScript, MySQL, REST API, JWT authentication and GitHub OAuth.

## Tasks done

| Level | Task | What it does | Folder |
|---|---|---|---|
| 1 | Task 1 | Student registration form, Express server, EJS output | `Level_1/Task_1` |
| 1 | Task 2 | Client side and server side validation, temporary storage of students | `Level_1/Task_2` |
| 2 | Task 3 | Responsive multi-section page with Bootstrap and CSS animations | `Level_2/Task_3` |
| 2 | Task 4 | Password strength check, dynamic DOM updates, client side routing | `Level_2/Task_4` |
| 3 | Task 5 | REST API with full CRUD operations and a fetch based frontend | `Level_3/Task_5` |
| 3 | Task 6 | MySQL database integration, user registration and login authentication, protected routes | `Level_3/Task_6` |
| 4 | Task 7 | GitHub OAuth login, external GitHub API integration, rate limiting and error handling | `Level_4/Task_7` |

All 7 tasks are completed.

## How to run a task

You need Node.js installed. Open a terminal in the task folder, for example:

cd Level_4/Task_7
npm install
npm run dev

Then open http://localhost:3000 in the browser.

Only one task can run at a time because every task uses port 3000.

## Notes

- Tasks 1 to 5 store students in memory, so the list is cleared when the server restarts.
- Tasks 6 and 7 use a MySQL database named `student_portal`, so the data stays saved.
- Tasks 6 and 7 need a `.env` file in the task folder. See `.env.example` in Task 7 for the values needed. The real `.env` file is not uploaded to GitHub.
- Task 7 also needs a GitHub OAuth app for the "Continue with GitHub" login.
- `node_modules` is not uploaded. Run `npm install` inside a task folder first.
