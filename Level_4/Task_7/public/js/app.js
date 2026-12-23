const authView = document.getElementById('authView');
const appView = document.getElementById('appView');
const userBox = document.getElementById('userBox');
const messageBox = document.getElementById('message');

const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const studentForm = document.getElementById('studentForm');
const lookupForm = document.getElementById('lookupForm');
const lookupResult = document.getElementById('lookupResult');

const formTitle = document.getElementById('formTitle');
const saveBtn = document.getElementById('saveBtn');
const cancelBtn = document.getElementById('cancelBtn');
const listBody = document.getElementById('listBody');
const listTitle = document.getElementById('listTitle');
const countText = document.getElementById('countText');

let currentUser = null;
let students = [];
// When this is set, the student form is editing that student instead of adding a new one
let editingId = null;
let departmentsLoaded = false;
let messageTimer = null;

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

/* ---------- Token storage ---------- */

function getToken() {
    try {
        return localStorage.getItem('token');
    } catch (error) {
        return null;
    }
}

function setToken(token) {
    try {
        if (token) {
            localStorage.setItem('token', token);
        } else {
            localStorage.removeItem('token');
        }
    } catch (error) {
        // Storage can be blocked in private mode. The user simply has to log in again next time.
    }
}

/* ---------- Requests ---------- */

// One helper for every request. It adds the login token and handles an expired session.
async function api(method, url, body) {
    const options = { method, headers: {} };
    const token = getToken();

    if (token) {
        options.headers.Authorization = `Bearer ${token}`;
    }

    if (body) {
        options.headers['Content-Type'] = 'application/json';
        options.body = JSON.stringify(body);
    }

    const response = await fetch(url, options);
    let data = null;

    if (response.status !== 204) {
        try {
            data = await response.json();
        } catch (error) {
            data = null;
        }
    }

    if (response.status === 401 && token) {
        logout('Your session has expired. Please log in again.');
    }

    return { ok: response.ok, status: response.status, data };
}

function showMessage(text, type) {
    clearTimeout(messageTimer);
    const cssClass = type === 'error' ? 'form-error' : 'notice';
    messageBox.innerHTML = `<div class="${cssClass}">${escapeHtml(text)}</div>`;

    messageTimer = setTimeout(() => {
        messageBox.innerHTML = '';
    }, 5000);
}

/* ---------- Validation (same rules as the server) ---------- */

const emailRule = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) ? '' : 'Enter a valid email address.';
const nameRule = value => value.trim().length >= 3 && value.trim().length <= 50 ? '' : 'Name must be 3 to 50 characters.';

function strongPasswordRule(value) {
    const strong = value.length >= 8 && /[a-z]/.test(value) && /[A-Z]/.test(value) &&
        /\d/.test(value) && /[^A-Za-z0-9]/.test(value);
    return strong ? '' : 'Use 8+ characters with uppercase, lowercase, a number and a symbol.';
}

const loginRules = {
    email: emailRule,
    password: value => value ? '' : 'Enter your password.'
};

const registerRules = {
    name: nameRule,
    email: emailRule,
    password: strongPasswordRule,
    confirmPassword: (value, form) => value === form.elements.password.value ? '' : 'Passwords do not match.'
};

const studentRules = {
    name: nameRule,
    email: emailRule,
    phone: value => /^[6-9]\d{9}$/.test(value.trim()) ? '' : 'Enter a 10-digit mobile number starting with 6 to 9.',
    department: value => value ? '' : 'Please select a department.'
};

function showFieldError(form, field, message) {
    form.querySelector(`[data-error-for="${field}"]`).textContent = message;
    form.elements[field].classList.toggle('invalid', Boolean(message));
}

function clearErrors(form) {
    Array.from(form.querySelectorAll('[data-error-for]')).forEach(box => {
        showFieldError(form, box.dataset.errorFor, '');
    });
}

function checkField(form, rules, field) {
    const message = rules[field](form.elements[field].value, form);
    showFieldError(form, field, message);
    return message === '';
}

// Checks every field, focuses the first wrong one and returns true only if all are fine
function checkAll(form, rules) {
    const results = Object.keys(rules).map(field => ({ field, ok: checkField(form, rules, field) }));
    const firstBad = results.find(result => !result.ok);

    if (firstBad) {
        form.elements[firstBad.field].focus();
        return false;
    }

    return true;
}

// Check a field when the user leaves it, then keep checking while they fix it
function watchFields(form, rules) {
    Object.keys(rules).forEach(field => {
        const input = form.elements[field];
        input.addEventListener('blur', () => checkField(form, rules, field));
        input.addEventListener('input', () => {
            if (input.classList.contains('invalid')) {
                checkField(form, rules, field);
            }
        });
    });
}

function applyServerErrors(form, errors) {
    let shown = false;

    Object.keys(errors || {}).forEach(field => {
        if (form.elements[field]) {
            showFieldError(form, field, errors[field]);
            shown = true;
        }
    });

    return shown;
}

function readValues(form, rules) {
    const values = {};
    Object.keys(rules).forEach(field => {
        values[field] = form.elements[field].value;
    });
    return values;
}

/* ---------- Views ---------- */

function showAuthView() {
    authView.hidden = false;
    appView.hidden = true;
    userBox.hidden = true;
    document.title = 'Student Portal Login';
}

function showAppView() {
    authView.hidden = true;
    appView.hidden = false;
    userBox.hidden = false;

    document.getElementById('userName').textContent = currentUser.name;
    document.getElementById('userRole').textContent = currentUser.role;
    listTitle.textContent = currentUser.role === 'admin' ? 'All students' : 'Your students';
    document.title = 'Student Manager';

    lookupForm.reset();
    lookupResult.innerHTML = '';
    resetStudentForm();
    loadDepartments();
    loadStudents();
}

function switchTab(showRegister) {
    registerForm.hidden = !showRegister;
    loginForm.hidden = showRegister;
    document.getElementById('showRegister').classList.toggle('active', showRegister);
    document.getElementById('showLogin').classList.toggle('active', !showRegister);
    clearErrors(loginForm);
    clearErrors(registerForm);
}

function logout(text) {
    setToken(null);
    currentUser = null;
    students = [];
    editingId = null;
    showAuthView();
    switchTab(false);

    if (text) {
        showMessage(text, text.startsWith('Your session') ? 'error' : 'success');
    }
}

/* ---------- Login and register ---------- */

async function submitAuth(event, kind) {
    event.preventDefault();

    const form = event.target;
    const rules = kind === 'login' ? loginRules : registerRules;

    if (!checkAll(form, rules)) {
        return;
    }

    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;

    try {
        const result = await api('POST', `/api/auth/${kind}`, readValues(form, rules));

        if (result.ok) {
            setToken(result.data.token);
            currentUser = result.data.user;
            form.reset();
            showMessage(kind === 'login' ? `Welcome back, ${currentUser.name}.` : 'Account created. You are logged in.', 'success');
            showAppView();
        } else if (!applyServerErrors(form, result.data && result.data.errors)) {
            showMessage((result.data && result.data.error) || 'Something went wrong. Please try again.', 'error');
        }
    } catch (error) {
        showMessage('Could not reach the server. Please try again.', 'error');
    }

    button.disabled = false;
}

/* ---------- Students: READ ---------- */

function renderList() {
    countText.textContent = students.length === 1 ? '1 student' : `${students.length} students`;

    if (students.length === 0) {
        listBody.innerHTML = '<p class="empty">No students yet. Add the first one above.</p>';
        return;
    }

    listBody.innerHTML = `
        <div class="table-wrap">
            <table>
                <thead>
                    <tr><th>ID</th><th>Name</th><th>Email</th><th>Phone</th><th>Department</th><th>Added by</th><th>Actions</th></tr>
                </thead>
                <tbody>
                    ${students.map(student => `
                        <tr class="${student.id === editingId ? 'editing' : ''}">
                            <td>${student.id}</td>
                            <td>${escapeHtml(student.name)}</td>
                            <td>${escapeHtml(student.email)}</td>
                            <td>${escapeHtml(student.phone)}</td>
                            <td>${escapeHtml(student.department)}</td>
                            <td>${escapeHtml(student.createdByName)}</td>
                            <td>
                                <div class="row-actions">
                                    <button type="button" class="btn small secondary" data-action="edit" data-id="${student.id}">Edit</button>
                                    <button type="button" class="btn small danger" data-action="delete" data-id="${student.id}">Delete</button>
                                </div>
                            </td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
    `;
}

async function loadStudents() {
    try {
        const result = await api('GET', '/api/students');

        if (!result.ok) {
            // A 401 already logged the user out inside api()
            if (result.status !== 401) {
                throw new Error('Request failed');
            }
            return;
        }

        students = result.data;
        renderList();
    } catch (error) {
        listBody.innerHTML = '<p class="form-error">Could not load students. Please check that the server is running.</p>';
        countText.textContent = '';
    }
}

async function loadDepartments() {
    if (departmentsLoaded) {
        return;
    }

    try {
        const result = await api('GET', '/api/departments');

        result.data.forEach(name => {
            const option = document.createElement('option');
            option.value = name;
            option.textContent = name;
            studentForm.elements.department.appendChild(option);
        });

        departmentsLoaded = true;
    } catch (error) {
        showMessage('Could not load the department list.', 'error');
    }
}

/* ---------- GitHub profile lookup (external API) ---------- */

function showLookupError(text) {
    lookupResult.innerHTML = `<p class="form-error">${escapeHtml(text)}</p>`;
}

function renderGithubProfile(profile) {
    const card = document.createElement('div');
    card.className = 'github-card';

    const avatar = document.createElement('img');
    avatar.src = profile.avatarUrl;
    avatar.alt = '';
    avatar.width = 64;
    avatar.height = 64;

    const info = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = profile.name ? `${profile.name} (@${profile.login})` : `@${profile.login}`;
    const stats = document.createElement('p');
    stats.textContent = `${profile.publicRepos} public repos, ${profile.followers} followers`;
    info.append(title, stats);

    if (profile.bio) {
        const bio = document.createElement('p');
        bio.textContent = profile.bio;
        info.append(bio);
    }

    const header = document.createElement('div');
    header.className = 'github-head';
    header.append(avatar, info);
    card.append(header);

    if (profile.repos.length > 0) {
        const list = document.createElement('ul');
        list.className = 'github-repos';

        profile.repos.forEach(repo => {
            const item = document.createElement('li');
            const link = document.createElement('a');
            link.href = repo.url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.textContent = repo.name;
            item.append(link, ` - ${repo.language || 'No language'}, ${repo.stars} stars`);
            list.append(item);
        });

        card.append(list);
    }

    lookupResult.replaceChildren(card);
}

async function lookupGithub(event) {
    event.preventDefault();

    const username = lookupForm.elements.username.value.trim();

    if (!username) {
        showLookupError('Enter a GitHub username.');
        return;
    }

    const button = lookupForm.querySelector('button[type="submit"]');
    button.disabled = true;
    lookupResult.innerHTML = '<p class="empty">Searching GitHub...</p>';

    try {
        const result = await api('GET', `/api/github/users/${encodeURIComponent(username)}`);

        if (result.ok) {
            renderGithubProfile(result.data);
        } else if (result.status !== 401) {
            showLookupError((result.data && result.data.error) || 'Could not look up that user.');
        }
    } catch (error) {
        showLookupError('Could not reach the server. Please try again.');
    }

    button.disabled = false;
}

/* ---------- Students: form modes ---------- */

function resetStudentForm() {
    editingId = null;
    studentForm.reset();
    clearErrors(studentForm);
    formTitle.textContent = 'Add a student';
    saveBtn.textContent = 'Add student';
    cancelBtn.hidden = true;
    renderList();
}

function startEdit(student) {
    editingId = student.id;
    clearErrors(studentForm);

    Object.keys(studentRules).forEach(field => {
        studentForm.elements[field].value = student[field];
    });

    formTitle.textContent = `Edit student #${student.id}`;
    saveBtn.textContent = 'Save changes';
    cancelBtn.hidden = false;
    renderList();

    studentForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
    studentForm.elements.name.focus();
}

/* ---------- Students: CREATE and UPDATE ---------- */

async function saveStudent(event) {
    event.preventDefault();

    if (!checkAll(studentForm, studentRules)) {
        return;
    }

    const isEdit = editingId !== null;
    const method = isEdit ? 'PUT' : 'POST';
    const url = isEdit ? `/api/students/${editingId}` : '/api/students';

    saveBtn.disabled = true;

    try {
        const result = await api(method, url, readValues(studentForm, studentRules));

        if (result.ok) {
            showMessage(isEdit ? 'Student updated.' : 'Student added.', 'success');
            resetStudentForm();
            await loadStudents();
        } else if (result.status === 400 && applyServerErrors(studentForm, result.data && result.data.errors)) {
            // The field errors are already on the screen
        } else if (result.status === 403 || result.status === 404) {
            showMessage(result.data.error, 'error');
            resetStudentForm();
            await loadStudents();
        } else if (result.status !== 401) {
            showMessage((result.data && result.data.error) || 'Could not save the student. Please try again.', 'error');
        }
    } catch (error) {
        showMessage('Could not reach the server. Please try again.', 'error');
    }

    saveBtn.disabled = false;
}

/* ---------- Students: DELETE ---------- */

async function deleteStudent(student) {
    if (!confirm(`Delete ${student.name}?`)) {
        return;
    }

    try {
        const result = await api('DELETE', `/api/students/${student.id}`);

        if (result.status === 401) {
            return;
        }

        if (editingId === student.id) {
            resetStudentForm();
        }

        if (result.ok) {
            showMessage('Student deleted.', 'success');
        } else {
            showMessage((result.data && result.data.error) || 'Could not delete the student.', 'error');
        }

        await loadStudents();
    } catch (error) {
        showMessage('Could not reach the server. Please try again.', 'error');
    }
}

/* ---------- Events ---------- */

loginForm.addEventListener('submit', event => submitAuth(event, 'login'));
registerForm.addEventListener('submit', event => submitAuth(event, 'register'));
studentForm.addEventListener('submit', saveStudent);
lookupForm.addEventListener('submit', lookupGithub);

document.getElementById('showLogin').addEventListener('click', () => switchTab(false));
document.getElementById('showRegister').addEventListener('click', () => switchTab(true));
document.getElementById('logoutBtn').addEventListener('click', () => logout('You have been logged out.'));
cancelBtn.addEventListener('click', resetStudentForm);

watchFields(loginForm, loginRules);
watchFields(registerForm, registerRules);
watchFields(studentForm, studentRules);

studentForm.elements.phone.addEventListener('input', event => {
    event.target.value = event.target.value.replace(/\D/g, '');
});

// One listener on the list handles every Edit and Delete button
listBody.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (!button) {
        return;
    }

    const student = students.find(item => item.id === Number(button.dataset.id));
    if (!student) {
        return;
    }

    if (button.dataset.action === 'edit') {
        startEdit(student);
    } else {
        deleteStudent(student);
    }
});

/* ---------- Start ---------- */

// After GitHub login the server sends the browser back to /#token=... or /?error=...
function readLoginRedirect() {
    const token = new URLSearchParams(location.hash.slice(1)).get('token');
    const error = new URLSearchParams(location.search).get('error');

    if (token) {
        setToken(token);
    }

    if (token || error) {
        history.replaceState(null, '', location.pathname);
    }

    return { fromGithub: Boolean(token), error };
}

// If a token is saved from last time, check it with the server before showing the app
async function start() {
    const redirect = readLoginRedirect();

    if (!getToken()) {
        showAuthView();

        if (redirect.error) {
            showMessage(redirect.error, 'error');
        }
        return;
    }

    try {
        const result = await api('GET', '/api/auth/me');

        if (result.ok) {
            currentUser = result.data.user;
            showAppView();

            if (redirect.fromGithub) {
                showMessage(`Logged in with GitHub as ${currentUser.name}.`, 'success');
            }
        } else {
            setToken(null);
            showAuthView();
        }
    } catch (error) {
        showAuthView();
        showMessage('Could not reach the server. Please try again.', 'error');
    }
}

start();
