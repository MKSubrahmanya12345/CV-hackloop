const express = require('express');
const mysql = require('mysql2');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const session = require('express-session');
const path = require('path');
const fs = require('fs');

const app = express();

// Middleware
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static('public'));
app.use('/uploads', express.static('uploads'));

app.use(session({
  secret: 'supersecretkey',
  resave: false,
  saveUninitialized: false
}));

// MySQL connection
const db = mysql.createConnection({
  host: 'localhost',
  user: 'root',
  password: 'mybag468',   // change if needed
  database: 'cv_project'
});

db.connect(err => {
  if (err) throw err;
  console.log('✅ MySQL Connected');
});

// Multer storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'uploads/'),
  filename: (req, file, cb) => cb(null, Date.now() + path.extname(file.originalname))
});

const upload = multer({ storage });

// ===== ROUTES =====

// Registration
app.post('/register', async (req, res) => {
  const username = req.body.username.trim();
  const password = req.body.password.trim();
  const hashed = await bcrypt.hash(password, 10);

  const sql = 'INSERT INTO users (username, password) VALUES (?, ?)';
  db.query(sql, [username, hashed], (err, result) => {
    if (err) {
      if (err.code === 'ER_DUP_ENTRY') return res.send('Username already exists.');
      console.error('Register error:', err);
      return res.send('Error registering user.');
    }
    res.send('User registered successfully! <a href="/">Login now</a>');
  });
});

// Login
app.post('/login', (req, res) => {
  const username = req.body.username.trim();
  const password = req.body.password.trim();

  db.query('SELECT * FROM users WHERE username = ?', [username], async (err, results) => {
    if (err || results.length === 0) return res.send('Invalid username or password');

    const user = results[0];
    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.send('Invalid username or password');

    req.session.userId = user.id;
    req.session.username = user.username;
    res.redirect('/upload.html');
  });
});

// Logout
app.get('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/');
  });
});

// Upload images (up to 5 per user)
app.post('/upload', upload.array('images', 5), (req, res) => {
  if (!req.session.userId) return res.status(401).send('Please log in.');
  const userId = req.session.userId;
  const files = req.files;

  if (!files || files.length === 0) return res.send('No files uploaded.');

  db.query('SELECT COUNT(*) AS count FROM images WHERE user_id = ?', [userId], (err, result) => {
    if (err) return res.status(500).send('Database error');

    const existingCount = result[0].count;
    if (existingCount + files.length > 5) {
      return res.status(400).send(`You can upload only ${5 - existingCount} more images.`);
    }

    const sql = 'INSERT INTO images (user_id, filename) VALUES ?';
    const values = files.map(f => [userId, f.filename]);

    db.query(sql, [values], (err2) => {
      if (err2) return res.status(500).send('Database error');
      res.redirect('/my-images');
    });
  });
});

// View gallery
app.get('/my-images', (req, res) => {
  if (!req.session.userId) return res.status(401).send('Please log in.');
  const userId = req.session.userId;

  db.query('SELECT * FROM images WHERE user_id = ?', [userId], (err, results) => {
    if (err) return res.status(500).send('Database error');

    let html = `<h2>Your Images</h2><a href="/upload.html">Upload More</a> | <a href="/logout">Logout</a><br><br>`;
    if (results.length === 0) html += '<p>No images uploaded yet.</p>';

    results.forEach(img => {
      html += `
        <div style="display:inline-block; margin:10px; text-align:center;">
          <img src="/uploads/${img.filename}" width="200"><br>
          <form action="/delete/${img.id}" method="POST" style="margin-top:5px;">
            <button type="submit">Delete</button>
          </form>
        </div>
      `;
    });

    res.send(html);
  });
});

// Delete image
app.post('/delete/:id', (req, res) => {
  if (!req.session.userId) return res.status(401).send('Please log in.');
  const imgId = req.params.id;
  const userId = req.session.userId;

  db.query('SELECT * FROM images WHERE id = ? AND user_id = ?', [imgId, userId], (err, results) => {
    if (err || results.length === 0) return res.status(400).send('Image not found');

    const filename = results[0].filename;

    db.query('DELETE FROM images WHERE id = ? AND user_id = ?', [imgId, userId], (err2) => {
      if (err2) return res.status(500).send('Database error');

      fs.unlink(`uploads/${filename}`, (err3) => {
        if (err3) console.error('File delete error:', err3);
        res.redirect('/my-images');
      });
    });
  });
});

// Home route
app.get('/', (req, res) => {
  if (!req.session.userId) {
    return res.sendFile(path.join(__dirname, 'public', 'index.html'));
  }
  res.redirect('/upload.html');
});

// Start server
app.listen(3000, () => console.log('🚀 Server running on http://localhost:3000'));
