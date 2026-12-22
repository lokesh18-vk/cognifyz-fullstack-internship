const form = document.getElementById('studentForm');
const formTitle = document.getElementById('formTitle');
const saveBtn = document.getElementById('saveBtn');
const cancelBtn = document.getElementById('cancelBtn');
const messageBox = document.getElementById('message');
const listBody = document.getElementById('listBody');
const countText = document.getElementById('countText');

const fields = ['name', 'email', 'phone', 'department'];

let students = [];
// When this is set, the form is editing that student instead of adding a new one
let editingId = null;
let messageTimer = null;

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// One helper for every request, so each action below stays short
async function api(method, url, body) {
    const options = { method, headers: {} };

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

    return { ok: response.ok, status: response.status, data };
}

function showMessage(text, type) {
    clearTimeout(messageTimer);
    const cssClass = type === 'error' ? 'form-error' : 'notice';
    messageBox.innerHTML = `<div class="${cssClass}">${escapeHtml(text)}</div>`;

    messageTimer = setTimeout(() => {
        messageBox.innerHTML = '';
    }, 4000);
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
    department(value) {
        return value ? '' : 'Please select a department.';
    }
};

function showFieldError(field, message) {
    const input = form.elements[field];
    form.querySelector(`[data-error-for="${field}"]`).textContent = message;
    input.classList.toggle('invalid', Boolean(message));
}

function checkField(field) {
    const message = validators[field](form.elements[field].value);
    showFieldError(field, message);
    return message === '';
}

function clearErrors() {
    fields.forEach(field => showFieldError(field, ''));
}

/* ---------- Table ---------- */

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
                    <tr><th>ID</th><th>Name</th><th>Email</th><th>Phone</th><th>Department</th><th>Actions</th></tr>
                </thead>
                <tbody>
                    ${students.map(student => `
                        <tr class="${student.id === editingId ? 'editing' : ''}">
                            <td>${student.id}</td>
                            <td>${escapeHtml(student.name)}</td>
                            <td>${escapeHtml(student.email)}</td>
                            <td>${escapeHtml(student.phone)}</td>
                            <td>${escapeHtml(student.department)}</td>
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

/* ---------- READ ---------- */

async function loadStudents() {
    try {
        const result = await api('GET', '/api/students');
        if (!result.ok) {
            throw new Error('Request failed');
        }
        students = result.data;
        renderList();
    } catch (error) {
        listBody.innerHTML = '<p class="form-error">Could not load students. Please check that the server is running.</p>';
        countText.textContent = '';
    }
}

async function loadDepartments() {
    try {
        const result = await api('GET', '/api/departments');
        const select = form.elements.department;

        result.data.forEach(name => {
            const option = document.createElement('option');
            option.value = name;
            option.textContent = name;
            select.appendChild(option);
        });
    } catch (error) {
        showMessage('Could not load the department list.', 'error');
    }
}

/* ---------- Form modes ---------- */

function resetForm() {
    editingId = null;
    form.reset();
    clearErrors();
    formTitle.textContent = 'Add a student';
    saveBtn.textContent = 'Add student';
    cancelBtn.hidden = true;
    renderList();
}

function startEdit(student) {
    editingId = student.id;
    clearErrors();

    fields.forEach(field => {
        form.elements[field].value = student[field];
    });

    formTitle.textContent = `Edit student #${student.id}`;
    saveBtn.textContent = 'Save changes';
    cancelBtn.hidden = false;
    renderList();

    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    form.elements.name.focus();
}

/* ---------- CREATE and UPDATE ---------- */

async function saveStudent(event) {
    event.preventDefault();

    const results = fields.map(field => ({ field, ok: checkField(field) }));
    const firstBad = results.find(result => !result.ok);

    if (firstBad) {
        form.elements[firstBad.field].focus();
        return;
    }

    const data = {};
    fields.forEach(field => {
        data[field] = form.elements[field].value;
    });

    const isEdit = editingId !== null;
    const method = isEdit ? 'PUT' : 'POST';
    const url = isEdit ? `/api/students/${editingId}` : '/api/students';

    saveBtn.disabled = true;

    try {
        const result = await api(method, url, data);

        if (result.ok) {
            showMessage(isEdit ? 'Student updated.' : 'Student added.', 'success');
            resetForm();
            await loadStudents();
        } else if (result.status === 400 && result.data && result.data.errors) {
            Object.keys(result.data.errors).forEach(field => {
                if (form.elements[field]) {
                    showFieldError(field, result.data.errors[field]);
                }
            });
        } else if (result.status === 404) {
            showMessage('That student no longer exists. The list has been refreshed.', 'error');
            resetForm();
            await loadStudents();
        } else {
            showMessage('Could not save the student. Please try again.', 'error');
        }
    } catch (error) {
        showMessage('Could not reach the server. Please try again.', 'error');
    }

    saveBtn.disabled = false;
}

/* ---------- DELETE ---------- */

async function deleteStudent(student) {
    if (!confirm(`Delete ${student.name}?`)) {
        return;
    }

    try {
        const result = await api('DELETE', `/api/students/${student.id}`);

        if (result.ok || result.status === 404) {
            if (editingId === student.id) {
                resetForm();
            }
            showMessage(result.ok ? 'Student deleted.' : 'That student was already deleted.', result.ok ? 'success' : 'error');
            await loadStudents();
        } else {
            showMessage('Could not delete the student. Please try again.', 'error');
        }
    } catch (error) {
        showMessage('Could not reach the server. Please try again.', 'error');
    }
}

/* ---------- Events ---------- */

form.addEventListener('submit', saveStudent);
cancelBtn.addEventListener('click', resetForm);

form.elements.phone.addEventListener('input', event => {
    event.target.value = event.target.value.replace(/\D/g, '');
});

fields.forEach(field => {
    const input = form.elements[field];
    input.addEventListener('blur', () => checkField(field));
    input.addEventListener('input', () => {
        if (input.classList.contains('invalid')) {
            checkField(field);
        }
    });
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

loadDepartments();
loadStudents();
