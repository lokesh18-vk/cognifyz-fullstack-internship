const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const departments = [
    'Information Technology',
    'Computer Science',
    'Electronics'
];

app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.get('/', (req, res) => {
    res.render('index', {
        student: {},
        errors: [],
        success: false,
        departments
    });
});

app.post('/register', (req, res) => {
    const body = req.body || {};

    const student = {
        name: String(body.name || '').trim(),
        email: String(body.email || '').trim().toLowerCase(),
        phone: String(body.phone || '').trim(),
        department: String(body.department || '').trim()
    };

    const errors = [];

    if (student.name.length < 3 || student.name.length > 50) {
        errors.push('Name must contain 3 to 50 characters.');
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(student.email)) {
        errors.push('Please enter a valid email address.');
    }

    if (!/^[6-9]\d{9}$/.test(student.phone)) {
        errors.push('Please enter a valid 10-digit mobile number.');
    }

    if (!departments.includes(student.department)) {
        errors.push('Please select a valid department.');
    }

    if (errors.length > 0) {
        return res.status(400).render('index', {
            student,
            errors,
            success: false,
            departments
        });
    }

    res.render('index', {
        student,
        errors: [],
        success: true,
        departments
    });
});

app.use((req, res) => {
    res.status(404).send('Page not found.');
});

app.listen(PORT, error => {
    if (error) {
        console.error(`Could not start the server on port ${PORT}: ${error.message}`);
        process.exit(1);
    }

    console.log(`Server is running at http://localhost:${PORT}`);
});