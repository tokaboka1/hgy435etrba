// server.js
// Simple Express proxy for Roblox username -> userid and avatar headshot
// Usage: node server.js

const express = require('express');
const axios = require('axios');
const cors = require('cors');

const app = express();
app.use(cors()); // allow your frontend to call this server
app.use(express.json());

const PORT = process.env.PORT || 3000;

/**
 * POST /api/userid
 * body: { username: "Builderman" }
 * response: { userId: 12345, username: "Builderman" }
 */
app.post('/api/userid', async (req, res) => {
  try {
    const username = (req.body.username || '').trim();
    if (!username) return res.status(400).json({ error: 'username required' });

    // Try modern POST endpoint first
    try {
      const r = await axios.post(
        'https://users.roblox.com/v1/usernames/users',
        { usernames: [username], excludeBannedUsers: false },
        { headers: { 'Content-Type': 'application/json' }, timeout: 8000 }
      );
      const data = r.data;
      if (data && Array.isArray(data.data) && data.data.length > 0 && data.data[0].id) {
        return res.json({ userId: data.data[0].id, username: data.data[0].name || username });
      }
    } catch (err) {
      // swallow and try fallback
    }

    // Fallback legacy endpoint
    try {
      const r2 = await axios.get(
        `https://api.roblox.com/users/get-by-username?username=${encodeURIComponent(username)}`,
        { timeout: 8000 }
      );
      const j = r2.data;
      const id = j && (j.Id || j.id);
      if (id) return res.json({ userId: id, username: j.Username || username });
    } catch (err) {
      // fallback failed
    }

    return res.status(404).json({ error: 'User not found. Check spelling.' });
  } catch (err) {
    console.error('userid error', err?.toString());
    return res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/avatar/:userid
 * Query: size (optional, default 150)
 * Returns JSON { imageUrl } where imageUrl is an absolute Roblox thumbnail URL.
 *
 * If you prefer the server to redirect directly to the image (so the browser loads it),
 * call /api/avatar/12345?size=150&redirect=1
 */
app.get('/api/avatar/:userid', async (req, res) => {
  try {
    const userId = req.params.userid;
    const size = parseInt(req.query.size) || 150;
    const doRedirect = req.query.redirect === '1' || req.query.redirect === 'true';

    if (!/^\d+$/.test(userId)) return res.status(400).json({ error: 'invalid userId' });

    const url = `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${encodeURIComponent(
      userId
    )}&size=${size}x${size}&format=png&isCircular=false`;

    const r = await axios.get(url, { timeout: 8000 });
    const data = r.data;
    if (!data || !Array.isArray(data.data) || data.data.length === 0)
      return res.status(404).json({ error: 'avatar not available' });

    const entry = data.data[0];
    if (!(entry && entry.imageUrl)) return res.status(404).json({ error: 'no image URL' });

    if (doRedirect) {
      // redirect browser to Roblox image (this avoids CORS issues for image tags)
      return res.redirect(entry.imageUrl);
    } else {
      return res.json({ imageUrl: entry.imageUrl });
    }
  } catch (err) {
    console.error('avatar error', err?.toString());
    return res.status(500).json({ error: 'Failed to fetch avatar' });
  }
});

app.listen(PORT, () => {
  console.log(`Roblox proxy server listening on http://localhost:${PORT}`);
});
