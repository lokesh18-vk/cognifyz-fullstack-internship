# Cognifyz Full Stack Internship

This repository has my work for the Cognifyz Full Stack Development internship. I am building one Student Portal, and each task adds something new to it.

Tech used: Node.js, Express, EJS, Bootstrap, HTML, CSS and JavaScript.

## Tasks done

| Level | Task | What it does | Folder |
|---|---|---|---|
| 1 | Task 1 | Student registration form, Express server, EJS output | `Level_1/Task_1` |
| 1 | Task 2 | Client side and server side validation, temporary storage of students | `Level_1/Task_2` |
| 2 | Task 3 | Responsive multi-section page with Bootstrap and CSS animations | `Level_2/Task_3` |
| 2 | Task 4 | Password strength check, dynamic DOM updates, client side routing | `Level_2/Task_4` |

More tasks will be added as I finish them.

## How to run a task

You need Node.js installed. Open a terminal in the task folder, for example:

```
cd Level_2/Task_4
npm install
npm run dev
```

Then open http://localhost:3000 in the browser.

Only one task can run at a time because every task uses port 3000.

## Notes

- Students are stored in memory, so the list is cleared when the server restarts.
- `node_modules` is not uploaded. Run `npm install` inside a task folder first.
