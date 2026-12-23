const express = require('express');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');

const app = express();
const PORT = process.env.PORT || 3000;

const DB_NAME = process.env.DB_NAME || 'student_portal';
const dbConfig = {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    allowPublicKeyRetrieval: true    
};
const JWT_SECRET = process.env.JWT_SECRET;

const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
const GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID;
const GITHUB_CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET;
const GITHUB_WEB = process.env.GITHUB_WEB_URL || 'https://github.com';
const GITHUB_API = process.env.GITHUB_API_URL || 'https://api.github.com';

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

/* ---------- Rate limiting ---------- */

function createLimiter(minutes, limit, message, extra = {}) {
    return rateLimit({
        windowMs: minutes * 60 * 1000,
        limit,
        standardHeaders: true,
        legacyHeaders: false,
        message: { error: message },
        ...extra
    });
}

const apiLimiter = createLimiter(15, 300, 'Too many requests. Please try again in a few minutes.');
// Only failed attempts are counted, so a user who logs in correctly is never blocked
const authLimiter = createLimiter(15, 10, 'Too many attempts. Please wait 15 minutes and try again.', {
    skipSuccessfulRequests: true
});
const lookupLimiter = createLimiter(1, 10, 'You are searching too fast. Please wait a minute.');

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/api', apiLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);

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
            password_hash VARCHAR(100) NULL,
            github_id VARCHAR(30) NULL UNIQUE,
            role ENUM('admin', 'user') NOT NULL DEFAULT 'user',
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // The users table from Task 6 has no github_id column, so add it when it is missing
    const [githubColumn] = await pool.query("SHOW COLUMNS FROM users LIKE 'github_id'");

    if (githubColumn.length === 0) {
        await pool.query(`
            ALTER TABLE users
            ADD COLUMN github_id VARCHAR(30) NULL UNIQUE,
            MODIFY password_hash VARCHAR(100) NULL
        `);
    }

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

// The very first account becomes the admin
async function getNewUserRole() {
    const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM users');
    return total === 0 ? 'admin' : 'user';
}

app.post('/api/auth/register', async (req, res) => {
    const { data, errors } = validateRegistration(req.body || {});

    if (Object.keys(errors).length > 0) {
        return res.status(400).json({ errors });
    }

    const role = await getNewUserRole();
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

    // Accounts created with GitHub have no password, so they can never match here
    const hasPassword = Boolean(user && user.password_hash);
    const passwordMatches = await bcrypt.compare(password, hasPassword ? user.password_hash : dummyHash);

    if (!hasPassword || !passwordMatches) {
        return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const safeUser = { id: user.id, name: user.name, email: user.email, role: user.role };
    res.json({ token: createToken(safeUser), user: safeUser });
});

app.get('/api/auth/me', authenticate, (req, res) => {
    res.json({ user: req.user });
});

/* ---------- Login with GitHub (OAuth) ---------- */

class GithubError extends Error {
    constructor(message, status) {
        super(message);
        this.status = status;
    }
}

function readCookie(req, name) {
    const cookies = (req.headers.cookie || '').split(';');

    for (const cookie of cookies) {
        const [key, ...rest] = cookie.trim().split('=');
        if (key === name) {
            return decodeURIComponent(rest.join('='));
        }
    }

    return '';
}

// Every call to GitHub goes through here, so a slow or broken GitHub gives a clear error
async function githubFetch(url, options = {}) {
    try {
        return await fetch(url, {
            ...options,
            headers: {
                Accept: 'application/vnd.github+json',
                'User-Agent': 'student-portal',
                ...options.headers
            },
            signal: AbortSignal.timeout(8000)
        });
    } catch (error) {
        if (error.name === 'TimeoutError') {
            throw new GithubError('GitHub took too long to respond. Please try again.', 504);
        }
        throw new GithubError('Could not reach GitHub. Please try again.', 502);
    }
}

function sendLoginError(res, text) {
    res.redirect(`/?error=${encodeURIComponent(text)}`);
}

// Step 2 of OAuth: swap the temporary code from GitHub for an access token
async function getGithubAccessToken(code) {
    const response = await githubFetch(`${GITHUB_WEB}/login/oauth/access_token`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
            client_id: GITHUB_CLIENT_ID,
            client_secret: GITHUB_CLIENT_SECRET,
            code,
            redirect_uri: `${BASE_URL}/api/auth/github/callback`
        })
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.access_token) {
        throw new GithubError(data.error_description || 'GitHub did not give an access token.', 502);
    }

    return data.access_token;
}

async function getGithubProfile(accessToken) {
    const headers = { Authorization: `Bearer ${accessToken}` };
    const profileResponse = await githubFetch(`${GITHUB_API}/user`, { headers });

    if (!profileResponse.ok) {
        throw new GithubError('Could not read your GitHub profile.', 502);
    }

    const profile = await profileResponse.json();

    // The email list is optional. If it fails we simply have no verified email.
    const emailResponse = await githubFetch(`${GITHUB_API}/user/emails`, { headers });
    const emails = emailResponse.ok ? await emailResponse.json() : [];
    const primary = emails.find(item => item.primary && item.verified);

    return {
        githubId: String(profile.id),
        name: String(profile.name || profile.login).slice(0, 50),
        verifiedEmail: primary ? primary.email.toLowerCase() : null,
        fallbackEmail: `${profile.login}@users.noreply.github.com`.toLowerCase()
    };
}

async function findOrCreateGithubUser(profile) {
    const columns = 'id, name, email, role';

    const [linked] = await pool.query(`SELECT ${columns} FROM users WHERE github_id = ?`, [profile.githubId]);
    if (linked.length > 0) {
        return linked[0];
    }

    // Someone who already registered with the same verified email gets their account linked
    if (profile.verifiedEmail) {
        const [existing] = await pool.query(`SELECT ${columns} FROM users WHERE email = ?`, [profile.verifiedEmail]);

        if (existing.length > 0) {
            await pool.query('UPDATE users SET github_id = ? WHERE id = ?', [profile.githubId, existing[0].id]);
            return existing[0];
        }
    }

    const email = profile.verifiedEmail || profile.fallbackEmail;
    const role = await getNewUserRole();
    const [result] = await pool.query(
        'INSERT INTO users (name, email, github_id, role) VALUES (?, ?, ?, ?)',
        [profile.name, email, profile.githubId, role]
    );

    return { id: result.insertId, name: profile.name, email, role };
}

// Step 1 of OAuth: send the browser to GitHub. The random state protects against forged callbacks.
app.get('/api/auth/github', (req, res) => {
    if (!GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET) {
        return sendLoginError(res, 'GitHub login is not set up. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET to the .env file.');
    }

    const state = crypto.randomBytes(16).toString('hex');
    res.cookie('oauth_state', state, { httpOnly: true, sameSite: 'lax', maxAge: 10 * 60 * 1000 });

    const params = new URLSearchParams({
        client_id: GITHUB_CLIENT_ID,
        redirect_uri: `${BASE_URL}/api/auth/github/callback`,
        scope: 'read:user user:email',
        state
    });

    res.redirect(`${GITHUB_WEB}/login/oauth/authorize?${params}`);
});

app.get('/api/auth/github/callback', async (req, res) => {
    const { code, state, error } = req.query;
    const savedState = readCookie(req, 'oauth_state');
    res.clearCookie('oauth_state');

    if (error) {
        return sendLoginError(res, 'GitHub login was cancelled.');
    }

    if (typeof code !== 'string' || typeof state !== 'string' || !savedState || state !== savedState) {
        return sendLoginError(res, 'The login could not be verified. Please try again.');
    }

    try {
        const accessToken = await getGithubAccessToken(code);
        const profile = await getGithubProfile(accessToken);
        const user = await findOrCreateGithubUser(profile);

        // The token goes in the #fragment so it is never sent to a server or saved in logs
        res.redirect(`/#token=${createToken(user)}`);
    } catch (err) {
        console.error('GitHub login failed:', err.message);
        sendLoginError(res, err instanceof GithubError ? err.message : 'Could not log in with GitHub. Please try again.');
    }
});

/* ---------- GitHub profile lookup (external API) ---------- */

app.get('/api/github/users/:username', authenticate, lookupLimiter, async (req, res) => {
    const username = req.params.username;

    if (!/^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(username)) {
        return res.status(400).json({ error: 'Enter a valid GitHub username.' });
    }

    const profileResponse = await githubFetch(`${GITHUB_API}/users/${username}`);

    if (profileResponse.status === 404) {
        return res.status(404).json({ error: 'No GitHub user found with that username.' });
    }

    // GitHub allows only 60 anonymous requests an hour for each IP address
    if (profileResponse.status === 403 || profileResponse.status === 429) {
        return res.status(429).json({ error: 'GitHub is limiting requests right now. Please try again later.' });
    }

    if (!profileResponse.ok) {
        throw new GithubError('GitHub returned an unexpected error. Please try again.', 502);
    }

    const profile = await profileResponse.json();

    // The repository list is a bonus. If it fails the profile is still shown.
    const reposResponse = await githubFetch(`${GITHUB_API}/users/${username}/repos?sort=updated&per_page=5`);
    const repos = reposResponse.ok ? await reposResponse.json() : [];

    res.json({
        login: profile.login,
        name: profile.name,
        bio: profile.bio,
        avatarUrl: profile.avatar_url,
        publicRepos: profile.public_repos,
        followers: profile.followers,
        repos: repos.map(repo => ({
            name: repo.name,
            url: repo.html_url,
            stars: repo.stargazers_count,
            language: repo.language
        }))
    });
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

    if (err instanceof GithubError) {
        return res.status(err.status).json({ error: err.message });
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
