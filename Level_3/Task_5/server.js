const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const departments = [
    'Information Technology',
    'Computer Science',
    'Electronics'
];

// Students live in memory, so they are cleared when the server restarts
let students = [];
let nextId = 1;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function cleanStudent(body) {
    return {
        name: String(body.name || '').trim(),
        email: String(body.email || '').trim().toLowerCase(),
        phone: String(body.phone || '').trim(),
        department: String(body.department || '').trim()
    };
}

// ignoreId lets a student keep their own email while being edited
function validateStudent(student, ignoreId) {
    const errors = {};

    if (student.name.length < 3 || student.name.length > 50) {
        errors.name = 'Name must be 3 to 50 characters.';
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(student.email)) {
        errors.email = 'Enter a valid email address.';
    } else if (students.some(item => item.email === student.email && item.id !== ignoreId)) {
        errors.email = 'This email is already registered.';
    }

    if (!/^[6-9]\d{9}$/.test(student.phone)) {
        errors.phone = 'Enter a 10-digit mobile number starting with 6 to 9.';
    }

    if (!departments.includes(student.department)) {
        errors.department = 'Please select a valid department.';
    }

    return errors;
}

function findStudent(req) {
    const id = Number(req.params.id);
    return students.find(student => student.id === id);
}

app.get('/api/departments', (req, res) => {
    res.json(departments);
});

// Read all
app.get('/api/students', (req, res) => {
    res.json(students);
});

// Read one
app.get('/api/students/:id', (req, res) => {
    const student = findStudent(req);

    if (!student) {
        return res.status(404).json({ error: 'Student not found.' });
    }

    res.json(student);
});

// Create
app.post('/api/students', (req, res) => {
    const data = cleanStudent(req.body || {});
    const errors = validateStudent(data, null);

    if (Object.keys(errors).length > 0) {
        return res.status(400).json({ errors });
    }

    const student = { id: nextId++, ...data };
    students.push(student);

    res.status(201).json(student);
});

// Update
app.put('/api/students/:id', (req, res) => {
    const student = findStudent(req);

    if (!student) {
        return res.status(404).json({ error: 'Student not found.' });
    }

    const data = cleanStudent(req.body || {});
    const errors = validateStudent(data, student.id);

    if (Object.keys(errors).length > 0) {
        return res.status(400).json({ errors });
    }

    Object.assign(student, data);
    res.json(student);
});

// Delete
app.delete('/api/students/:id', (req, res) => {
    const student = findStudent(req);

    if (!student) {
        return res.status(404).json({ error: 'Student not found.' });
    }

    students = students.filter(item => item.id !== student.id);
    res.status(204).end();
});

app.use('/api', (req, res) => {
    res.status(404).json({ error: 'API route not found.' });
});

app.use((err, req, res, next) => {
    if (err instanceof SyntaxError) {
        return res.status(400).json({ error: 'Invalid JSON in request body.' });
    }

    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server.' });
});

app.listen(PORT, error => {
    if (error) {
        console.error(`Could not start the server on port ${PORT}: ${error.message}`);
        process.exit(1);
    }

    console.log(`Server is running at http://localhost:${PORT}`);
});

