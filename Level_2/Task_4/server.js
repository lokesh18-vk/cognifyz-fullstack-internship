const express = require('express');
const crypto = require('crypto');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Students live in memory, so they are cleared when the server restarts
const students = [];

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 32).toString('hex');
    return `${salt}:${hash}`;
}

function validateStudent(body, existingStudents) {
    const errors = {};

    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const password = String(body.password || '');
    const confirmPassword = String(body.confirmPassword || '');

    if (name.length < 3 || name.length > 50) {
        errors.name = 'Name must be 3 to 50 characters.';
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errors.email = 'Enter a valid email address.';
    } else if (existingStudents.some(student => student.email === email)) {
        errors.email = 'This email is already registered.';
    }

    if (!/^[6-9]\d{9}$/.test(phone)) {
        errors.phone = 'Enter a 10-digit mobile number starting with 6 to 9.';
    }

    if (password.length < 8) {
        errors.password = 'Password must be at least 8 characters.';
    } else if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) ||
               !/\d/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
        errors.password = 'Use uppercase, lowercase, a number and a symbol.';
    }

    if (confirmPassword !== password) {
        errors.confirmPassword = 'Passwords do not match.';
    }

    return { errors, values: { name, email, phone, password } };
}

app.get('/api/students', (req, res) => {
    res.json(students.map(student => ({
        id: student.id,
        name: student.name,
        email: student.email,
        phone: student.phone,
        registeredAt: student.registeredAt
    })));
});

app.post('/api/students', (req, res) => {
    const { errors, values } = validateStudent(req.body || {}, students);

    if (Object.keys(errors).length > 0) {
        const status = errors.email === 'This email is already registered.' &&
            Object.keys(errors).length === 1 ? 409 : 400;
        return res.status(status).json({ errors });
    }

    const student = {
        id: students.length + 1,
        name: values.name,
        email: values.email,
        phone: values.phone,
        passwordHash: hashPassword(values.password),
        registeredAt: new Date().toISOString()
    };

    students.push(student);
    res.status(201).json({ message: 'Registration successful.', id: student.id });
});

app.use('/api', (req, res) => {
    res.status(404).json({ error: 'API route not found.' });
});

app.use((err, req, res, next) => {
    if (err instanceof SyntaxError) {
        return res.status(400).json({ errors: { form: 'Invalid request data.' } });
    }
    console.error(err);
    res.status(500).json({ errors: { form: 'Something went wrong on the server.' } });
});

app.listen(PORT, error => {
    if (error) {
        console.error(`Could not start the server on port ${PORT}: ${error.message}`);
        process.exit(1);
    }

    console.log(`Server is running at http://localhost:${PORT}`);
});
