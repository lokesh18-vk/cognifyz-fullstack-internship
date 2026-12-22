const app = document.getElementById('app');
const navLinks = document.querySelectorAll('.nav a');

// Message shown once on the next page after a successful registration
let flashMessage = '';

const passwordRules = [
    { id: 'length', text: 'At least 8 characters', test: value => value.length >= 8 },
    { id: 'lower', text: 'One lowercase letter', test: value => /[a-z]/.test(value) },
    { id: 'upper', text: 'One uppercase letter', test: value => /[A-Z]/.test(value) },
    { id: 'number', text: 'One number', test: value => /\d/.test(value) },
    { id: 'symbol', text: 'One symbol (for example @ or #)', test: value => /[^A-Za-z0-9]/.test(value) }
];

const strengthLevels = [
    { label: 'Very weak', color: '#c0392b' },
    { label: 'Weak', color: '#c0392b' },
    { label: 'Fair', color: '#d98a00' },
    { label: 'Good', color: '#7a9a1e' },
    { label: 'Strong', color: '#1b7f4b' }
];

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function getStrength(password) {
    if (!password) {
        return { score: 0, percent: 0, label: 'Start typing to see the strength', color: '#c0392b' };
    }

    let score = passwordRules.filter(rule => rule.test(password)).length;

    // A long password earns a little extra, but a password that misses rules can never be "Strong"
    if (password.length >= 12 && score === passwordRules.length) {
        score = 5;
    } else if (score === passwordRules.length) {
        score = 4;
    } else {
        score = Math.min(score, 3);
    }

    const level = strengthLevels[Math.max(score - 1, 0)];
    return {
        score,
        percent: (score / 5) * 100,
        label: level.label,
        color: level.color
    };
}

/* ---------- Validation (same rules as the server) ---------- */

const validators = {
    name(value) {
        const name = value.trim();
        return name.length >= 3 && name.length <= 50 ? '' : 'Name must be 3 to 50 characters.';
    },
    email(value) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) ? '' : 'Enter a valid email address.';
    },
    phone(value) {
        return /^[6-9]\d{9}$/.test(value.trim()) ? '' : 'Enter a 10-digit mobile number starting with 6 to 9.';
    },
    password(value) {
        return passwordRules.every(rule => rule.test(value)) ? '' : 'Password does not meet all the rules below.';
    },
    confirmPassword(value, form) {
        if (!value) {
            return 'Please confirm your password.';
        }
        return value === form.elements.password.value ? '' : 'Passwords do not match.';
    }
};

/* ---------- Views ---------- */

function renderHome() {
    app.innerHTML = `
        <section class="panel">
            <h1>Student registration, in one place</h1>
            <p class="lead">Create a student account with a strong password, then see everyone who has registered.</p>
            <div class="home-actions">
                <a class="btn" href="#/register">Register a student</a>
                <a class="btn secondary" href="#/students">View students</a>
            </div>
        </section>
    `;
}

function renderRegister() {
    app.innerHTML = `
        <section class="panel">
            <h1>Register</h1>
            <p class="lead">All fields are required.</p>
            <div id="formError"></div>
            <form id="registerForm" novalidate>
                <div class="field">
                    <label for="name">Full name</label>
                    <input id="name" name="name" type="text" autocomplete="name" maxlength="50">
                    <div class="field-error" data-error-for="name"></div>
                </div>
                <div class="field">
                    <label for="email">Email</label>
                    <input id="email" name="email" type="email" autocomplete="email">
                    <div class="field-error" data-error-for="email"></div>
                </div>
                <div class="field">
                    <label for="phone">Mobile number</label>
                    <input id="phone" name="phone" type="tel" inputmode="numeric" maxlength="10" autocomplete="tel">
                    <div class="field-error" data-error-for="phone"></div>
                </div>
                <div class="field">
                    <label for="password">Password</label>
                    <div class="password-row">
                        <input id="password" name="password" type="password" autocomplete="new-password">
                        <button type="button" class="toggle-btn" id="togglePassword" aria-pressed="false">Show</button>
                    </div>
                    <div class="meter" aria-hidden="true"><div class="meter-bar" id="meterBar"></div></div>
                    <div class="meter-label" id="meterLabel" aria-live="polite"></div>
                    <ul class="rules" id="rulesList">
                        ${passwordRules.map(rule => `<li data-rule="${rule.id}">${rule.text}</li>`).join('')}
                    </ul>
                    <div class="field-error" data-error-for="password"></div>
                </div>
                <div class="field">
                    <label for="confirmPassword">Confirm password</label>
                    <input id="confirmPassword" name="confirmPassword" type="password" autocomplete="new-password">
                    <div class="field-error" data-error-for="confirmPassword"></div>
                </div>
                <button class="btn" type="submit" id="submitBtn">Create account</button>
            </form>
        </section>
    `;

    setupRegisterForm();
}

async function renderStudents() {
    app.innerHTML = `
        <section class="panel">
            <h1>Registered students</h1>
            <div id="notice"></div>
            <div id="studentsBody"><p class="empty">Loading students...</p></div>
        </section>
    `;

    if (flashMessage) {
        document.getElementById('notice').innerHTML = `<div class="notice">${escapeHtml(flashMessage)}</div>`;
        flashMessage = '';
    }

    const body = document.getElementById('studentsBody');

    try {
        const response = await fetch('/api/students');
        if (!response.ok) {
            throw new Error('Request failed');
        }
        const students = await response.json();
        showStudentsTable(body, students);
    } catch (error) {
        body.innerHTML = '<p class="form-error">Could not load students. Please check that the server is running.</p>';
    }
}

function renderNotFound() {
    app.innerHTML = `
        <section class="panel">
            <h1>Page not found</h1>
            <p class="lead">This page does not exist.</p>
            <a class="btn" href="#/">Go home</a>
        </section>
    `;
}

/* ---------- Students table (built dynamically) ---------- */

function showStudentsTable(container, students) {
    if (students.length === 0) {
        container.innerHTML = `
            <p class="empty">No students yet.</p>
            <a class="btn" href="#/register">Register the first student</a>
        `;
        return;
    }

    container.innerHTML = `
        <div class="toolbar">
            <input type="search" id="searchBox" placeholder="Search by name or email" aria-label="Search students">
            <span class="count" id="countText" aria-live="polite"></span>
        </div>
        <div class="table-wrap">
            <table>
                <thead>
                    <tr><th>#</th><th>Name</th><th>Email</th><th>Phone</th><th>Registered</th></tr>
                </thead>
                <tbody id="studentRows"></tbody>
            </table>
        </div>
    `;

    const rows = document.getElementById('studentRows');
    const countText = document.getElementById('countText');
    const searchBox = document.getElementById('searchBox');

    function draw() {
        const term = searchBox.value.trim().toLowerCase();
        const matches = students.filter(student =>
            student.name.toLowerCase().includes(term) || student.email.includes(term)
        );

        if (matches.length === 0) {
            rows.innerHTML = '<tr><td colspan="5" class="empty">No student matches your search.</td></tr>';
        } else {
            rows.innerHTML = matches.map(student => `
                <tr>
                    <td>${student.id}</td>
                    <td>${escapeHtml(student.name)}</td>
                    <td>${escapeHtml(student.email)}</td>
                    <td>${escapeHtml(student.phone)}</td>
                    <td>${new Date(student.registeredAt).toLocaleString()}</td>
                </tr>
            `).join('');
        }

        countText.textContent = `Showing ${matches.length} of ${students.length}`;
    }

    searchBox.addEventListener('input', draw);
    draw();
}

/* ---------- Register form behaviour ---------- */

function showFieldError(form, field, message) {
    const input = form.elements[field];
    const errorBox = form.querySelector(`[data-error-for="${field}"]`);

    errorBox.textContent = message;
    input.classList.toggle('invalid', Boolean(message));
    input.classList.toggle('valid', !message && input.value !== '');
}

function checkField(form, field) {
    const message = validators[field](form.elements[field].value, form);
    showFieldError(form, field, message);
    return message === '';
}

function updatePasswordFeedback(value) {
    const strength = getStrength(value);
    const bar = document.getElementById('meterBar');

    bar.style.width = `${strength.percent}%`;
    bar.style.background = strength.color;
    document.getElementById('meterLabel').textContent = value
        ? `Strength: ${strength.label}`
        : strength.label;

    passwordRules.forEach(rule => {
        const item = document.querySelector(`[data-rule="${rule.id}"]`);
        item.classList.toggle('met', rule.test(value));
    });
}

function setupRegisterForm() {
    const form = document.getElementById('registerForm');
    const submitBtn = document.getElementById('submitBtn');
    const formError = document.getElementById('formError');
    const fields = Object.keys(validators);

    updatePasswordFeedback('');

    // Only digits are allowed in the phone field
    form.elements.phone.addEventListener('input', event => {
        event.target.value = event.target.value.replace(/\D/g, '');
    });

    form.elements.password.addEventListener('input', event => {
        updatePasswordFeedback(event.target.value);
        if (form.elements.confirmPassword.value) {
            checkField(form, 'confirmPassword');
        }
    });

    document.getElementById('togglePassword').addEventListener('click', event => {
        const button = event.currentTarget;
        const hidden = form.elements.password.type === 'password';
        const newType = hidden ? 'text' : 'password';

        form.elements.password.type = newType;
        form.elements.confirmPassword.type = newType;
        button.textContent = hidden ? 'Hide' : 'Show';
        button.setAttribute('aria-pressed', String(hidden));
    });

    // Check each field when the user leaves it, then keep checking as they fix it
    fields.forEach(field => {
        const input = form.elements[field];
        input.addEventListener('blur', () => checkField(form, field));
        input.addEventListener('input', () => {
            if (input.classList.contains('invalid')) {
                checkField(form, field);
            }
        });
    });

    form.addEventListener('submit', async event => {
        event.preventDefault();
        formError.innerHTML = '';

        const results = fields.map(field => ({ field, ok: checkField(form, field) }));
        const firstBad = results.find(result => !result.ok);

        if (firstBad) {
            form.elements[firstBad.field].focus();
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Creating account...';

        const data = {};
        fields.forEach(field => {
            data[field] = form.elements[field].value;
        });

        try {
            const response = await fetch('/api/students', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data)
            });
            const result = await response.json();

            if (response.status === 201) {
                flashMessage = `${data.name.trim()} was registered successfully.`;
                location.hash = '#/students';
                return;
            }

            const serverErrors = result.errors || {};
            let firstServerField = null;

            Object.keys(serverErrors).forEach(field => {
                if (form.elements[field] && field !== 'form') {
                    showFieldError(form, field, serverErrors[field]);
                    firstServerField = firstServerField || field;
                }
            });

            if (firstServerField) {
                form.elements[firstServerField].focus();
            } else {
                formError.innerHTML = `<div class="form-error">${escapeHtml(serverErrors.form || 'Registration failed. Please try again.')}</div>`;
            }
        } catch (error) {
            formError.innerHTML = '<div class="form-error">Could not reach the server. Please try again.</div>';
        }

        submitBtn.disabled = false;
        submitBtn.textContent = 'Create account';
    });
}

/* ---------- Client-side router ---------- */

const routes = {
    '/': renderHome,
    '/register': renderRegister,
    '/students': renderStudents
};

function handleRoute() {
    const path = location.hash.slice(1) || '/';
    const render = routes[path] || renderNotFound;

    navLinks.forEach(link => {
        link.classList.toggle('active', link.dataset.route === path);
    });

    render();

    document.title = path === '/' ? 'Student Portal' : `${path.slice(1)[0].toUpperCase()}${path.slice(2)} | Student Portal`;
    window.scrollTo(0, 0);
    app.focus();
}

window.addEventListener('hashchange', handleRoute);
handleRoute();
