const express = require('express');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = process.env.PORT || 3000;

const DB_NAME = process.env.DB_NAME || 'student_portal';
const dbConfig = {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || ''
};
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET || JWT_SECRET.length < 16) {
    console.error('JWT_SECRET is missing. Add it to the .env file (at least 16 characters).');
    process.exit(1);
}

if (!/^\w+$/.test(DB_NAME)) {
    console.error('DB_NAME can only contain letters, numbers and underscores.');
    process.exit(1);
}

const departments = [
    'Information Technology',
    'Computer Science',
    'Electronics'
];

let pool;

// Used when the email does not exist, so a wrong email and a wrong password take the same time
const dummyHash = bcrypt.hashSync('not-a-real-password', 10);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

/* ---------- Database setup ---------- */

async function setupDatabase() {
    const connection = await mysql.createConnection(dbConfig);
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\``);
    await connection.end();

    pool = mysql.createPool({
        ...dbConfig,
        database: DB_NAME,
        waitForConnections: true,
        connectionLimit: 10
    });

    await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(50) NOT NULL,
            email VARCHAR(100) NOT NULL UNIQUE,
            password_hash VARCHAR(100) NOT NULL,
            role ENUM('admin', 'user') NOT NULL DEFAULT 'user',
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS students (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(50) NOT NULL,
            email VARCHAR(100) NOT NULL UNIQUE,
            phone VARCHAR(10) NOT NULL,
            department VARCHAR(50) NOT NULL,
            created_by INT NOT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
        )
    `);
}

/* ---------- Validation ---------- */

function isStrongPassword(password) {
    return password.length >= 8 &&
        /[a-z]/.test(password) &&
        /[A-Z]/.test(password) &&
        /\d/.test(password) &&
        /[^A-Za-z0-9]/.test(password);
}

function validateRegistration(body) {
    const data = {
        name: String(body.name || '').trim(),
        email: String(body.email || '').trim().toLowerCase(),
        password: String(body.password || ''),
        confirmPassword: String(body.confirmPassword || '')
    };
    const errors = {};

    if (data.name.length < 3 || data.name.length > 50) {
        errors.name = 'Name must be 3 to 50 characters.';
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email) || data.email.length > 100) {
        errors.email = 'Enter a valid email address.';
    }

    if (!isStrongPassword(data.password)) {
        errors.password = 'Use 8+ characters with uppercase, lowercase, a number and a symbol.';
    }

    if (data.confirmPassword !== data.password) {
        errors.confirmPassword = 'Passwords do not match.';
    }

    return { data, errors };
}

function validateStudent(body) {
    const data = {
        name: String(body.name || '').trim(),
        email: String(body.email || '').trim().toLowerCase(),
        phone: String(body.phone || '').trim(),
        department: String(body.department || '').trim()
    };
    const errors = {};

    if (data.name.length < 3 || data.name.length > 50) {
        errors.name = 'Name must be 3 to 50 characters.';
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email) || data.email.length > 100) {
        errors.email = 'Enter a valid email address.';
    }

    if (!/^[6-9]\d{9}$/.test(data.phone)) {
        errors.phone = 'Enter a 10-digit mobile number starting with 6 to 9.';
    }

    if (!departments.includes(data.department)) {
        errors.department = 'Please select a valid department.';
    }

    return { data, errors };
}

/* ---------- Authentication ---------- */

function createToken(user) {
    return jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: '2h' });
}

// Runs before every protected route. It reads the token and loads the user from the database.
async function authenticate(req, res, next) {
    const [type, token] = (req.headers.authorization || '').split(' ');

    if (type !== 'Bearer' || !token) {
        return res.status(401).json({ error: 'Please log in first.' });
    }

    let payload;
    try {
        payload = jwt.verify(token, JWT_SECRET);
    } catch (error) {
        return res.status(401).json({ error: 'Your session has expired. Please log in again.' });
    }

    const [rows] = await pool.query(
        'SELECT id, name, email, role FROM users WHERE id = ?',
        [payload.id]
    );

    if (rows.length === 0) {
        return res.status(401).json({ error: 'Your account no longer exists.' });
    }

    req.user = rows[0];
    next();
}

app.post('/api/auth/register', async (req, res) => {
    const { data, errors } = validateRegistration(req.body || {});

    if (Object.keys(errors).length > 0) {
        return res.status(400).json({ errors });
    }

    // The very first account becomes the admin
    const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM users');
    const role = total === 0 ? 'admin' : 'user';
    const passwordHash = await bcrypt.hash(data.password, 10);

    try {
        const [result] = await pool.query(
            'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
            [data.name, data.email, passwordHash, role]
        );

        const user = { id: result.insertId, name: data.name, email: data.email, role };
        res.status(201).json({ token: createToken(user), user });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ errors: { email: 'This email is already registered.' } });
        }
        throw error;
    }
});

app.post('/api/auth/login', async (req, res) => {
    const email = String((req.body || {}).email || '').trim().toLowerCase();
    const password = String((req.body || {}).password || '');

    const [rows] = await pool.query(
        'SELECT id, name, email, password_hash, role FROM users WHERE email = ?',
        [email]
    );
    const user = rows[0];

    const passwordMatches = await bcrypt.compare(password, user ? user.password_hash : dummyHash);

    if (!user || !passwordMatches) {
        return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const safeUser = { id: user.id, name: user.name, email: user.email, role: user.role };
    res.json({ token: createToken(safeUser), user: safeUser });
});

app.get('/api/auth/me', authenticate, (req, res) => {
    res.json({ user: req.user });
});

app.get('/api/departments', (req, res) => {
    res.json(departments);
});

/* ---------- Students (login required) ---------- */

const STUDENT_SELECT = `
    SELECT s.id, s.name, s.email, s.phone, s.department,
           s.created_by AS createdBy, u.name AS createdByName
    FROM students s
    JOIN users u ON u.id = s.created_by
`;

async function getStudent(id) {
    const [rows] = await pool.query(`${STUDENT_SELECT} WHERE s.id = ?`, [id]);
    return rows[0];
}

// Admins can change every student. Other users can only change the ones they added.
function canModify(user, student) {
    return user.role === 'admin' || student.createdBy === user.id;
}

// Finds the student from the URL and checks the permission. Returns null after sending an error.
async function loadAllowedStudent(req, res) {
    const id = Number(req.params.id);
    const student = Number.isInteger(id) && id > 0 ? await getStudent(id) : null;

    if (!student) {
        res.status(404).json({ error: 'Student not found.' });
        return null;
    }

    if (!canModify(req.user, student)) {
        res.status(403).json({ error: 'You can only access students that you added.' });
        return null;
    }

    return student;
}

function sendDuplicateEmail(res) {
    return res.status(400).json({ errors: { email: 'This email is already registered.' } });
}

app.get('/api/students', authenticate, async (req, res) => {
    if (req.user.role === 'admin') {
        const [rows] = await pool.query(`${STUDENT_SELECT} ORDER BY s.id`);
        return res.json(rows);
    }

    const [rows] = await pool.query(`${STUDENT_SELECT} WHERE s.created_by = ? ORDER BY s.id`, [req.user.id]);
    res.json(rows);
});

app.get('/api/students/:id', authenticate, async (req, res) => {
    const student = await loadAllowedStudent(req, res);
    if (student) {
        res.json(student);
    }
});

app.post('/api/students', authenticate, async (req, res) => {
    const { data, errors } = validateStudent(req.body || {});

    if (Object.keys(errors).length > 0) {
        return res.status(400).json({ errors });
    }

    try {
        const [result] = await pool.query(
            'INSERT INTO students (name, email, phone, department, created_by) VALUES (?, ?, ?, ?, ?)',
            [data.name, data.email, data.phone, data.department, req.user.id]
        );
        res.status(201).json(await getStudent(result.insertId));
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return sendDuplicateEmail(res);
        }
        throw error;
    }
});

app.put('/api/students/:id', authenticate, async (req, res) => {
    const student = await loadAllowedStudent(req, res);
    if (!student) {
        return;
    }

    const { data, errors } = validateStudent(req.body || {});

    if (Object.keys(errors).length > 0) {
        return res.status(400).json({ errors });
    }

    try {
        await pool.query(
            'UPDATE students SET name = ?, email = ?, phone = ?, department = ? WHERE id = ?',
            [data.name, data.email, data.phone, data.department, student.id]
        );
        res.json(await getStudent(student.id));
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return sendDuplicateEmail(res);
        }
        throw error;
    }
});

app.delete('/api/students/:id', authenticate, async (req, res) => {
    const student = await loadAllowedStudent(req, res);
    if (!student) {
        return;
    }

    await pool.query('DELETE FROM students WHERE id = ?', [student.id]);
    res.status(204).end();
});

/* ---------- Errors ---------- */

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

/* ---------- Start ---------- */

function explainDatabaseError(error) {
    if (error.code === 'ECONNREFUSED') {
        return 'MySQL is not running. Start the MySQL service and try again.';
    }
    if (error.code === 'ER_ACCESS_DENIED_ERROR') {
        return 'MySQL rejected the user or password. Check DB_USER and DB_PASSWORD in the .env file.';
    }
    return error.message;
}

setupDatabase()
    .then(() => {
        app.listen(PORT, error => {
            if (error) {
                console.error(`Could not start the server on port ${PORT}: ${error.message}`);
                process.exit(1);
            }

            console.log(`Connected to MySQL database "${DB_NAME}"`);
            console.log(`Server is running at http://localhost:${PORT}`);
        });
    })
    .catch(error => {
        console.error(`Could not set up the database: ${explainDatabaseError(error)}`);
        process.exit(1);
    });
