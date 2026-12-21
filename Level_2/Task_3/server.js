const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const departments = [
    {
        name: 'Information Technology',
        tagline: 'Build the digital world',
        about: 'Networks, web development, databases and the systems that keep modern businesses running.'
    },
    {
        name: 'Computer Science',
        tagline: 'Think in algorithms',
        about: 'Programming, data structures, artificial intelligence and the theory behind great software.'
    },
    {
        name: 'Electronics',
        tagline: 'Where hardware meets code',
        about: 'Circuits, embedded systems and communication technology behind today\'s smart devices.'
    }
];

const departmentNames = departments.map(department => department.name);
const years = ['1st Year', '2nd Year', '3rd Year', '4th Year'];
const genders = ['Male', 'Female', 'Other'];
const interests = [
    'Web Development',
    'Mobile Apps',
    'Data Science',
    'Cloud Computing',
    'Cybersecurity'
];

// Temporary storage: data is lost when the server restarts
const students = [];

app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/vendor/bootstrap', express.static(path.join(__dirname, 'node_modules', 'bootstrap', 'dist')));

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

function pageData(extra) {
    return {
        departments,
        years,
        genders,
        interests,
        totalStudents: students.length,
        ...extra
    };
}

function readForm(body) {
    const text = key => String(body[key] || '').trim();

    return {
        name: text('name'),
        email: text('email').toLowerCase(),
        phone: text('phone'),
        gender: text('gender'),
        department: text('department'),
        year: text('year'),
        interests: [].concat(body.interests || [])
            .map(String)
            .filter(item => interests.includes(item)),
        address: text('address'),
        agree: body.agree === 'on'
    };
}

function validate(student) {
    const errors = {};

    if (student.name.length < 3 || student.name.length > 50) {
        errors.name = 'Name must contain 3 to 50 characters.';
    } else if (!/^[A-Za-z][A-Za-z .'-]*$/.test(student.name)) {
        errors.name = 'Name can only contain letters, spaces and . \' -';
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(student.email)) {
        errors.email = 'Please enter a valid email address.';
    } else if (students.some(saved => saved.email === student.email)) {
        errors.email = 'This email is already registered.';
    }

    if (!/^[6-9]\d{9}$/.test(student.phone)) {
        errors.phone = 'Please enter a valid 10-digit mobile number.';
    }

    if (!genders.includes(student.gender)) {
        errors.gender = 'Please select your gender.';
    }

    if (!departmentNames.includes(student.department)) {
        errors.department = 'Please select a valid department.';
    }

    if (!years.includes(student.year)) {
        errors.year = 'Please select your year of study.';
    }

    if (student.interests.length === 0) {
        errors.interests = 'Choose at least one area of interest.';
    }

    if (student.address.length < 10 || student.address.length > 200) {
        errors.address = 'Address must contain 10 to 200 characters.';
    }

    if (!student.agree) {
        errors.agree = 'You must accept the terms to continue.';
    }

    return errors;
}

app.get('/', (req, res) => {
    res.render('index', pageData({
        student: { interests: [] },
        errors: {}
    }));
});

app.post('/register', (req, res) => {
    const student = readForm(req.body || {});
    const errors = validate(student);

    if (Object.keys(errors).length > 0) {
        return res.status(400).render('index', pageData({ student, errors }));
    }

    students.push({
        id: students.length + 1,
        ...student,
        registeredAt: new Date()
    });

    res.redirect('/students?registered=1');
});

app.get('/students', (req, res) => {
    res.render('students', pageData({
        students,
        registered: req.query.registered === '1'
    }));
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
