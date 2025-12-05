# Backend Server - Team Chat App

## Setup Instructions

1. **Install Dependencies:**
   ```bash
   npm install
   ```

2. **Setup Environment Variables:**
   ```bash
   copy .env.example .env
   ```
   Then edit `.env` file with your MongoDB connection string.

3. **Start MongoDB:**
   - If using local MongoDB, make sure MongoDB is running:
     ```bash
     mongod
     ```
   - Or use MongoDB Atlas (cloud) and update `DATABASE_URL` in `.env`

4. **Start the Server:**
   ```bash
   npm start
   ```
   Or for development with auto-reload:
   ```bash
   npm run dev
   ```

5. **Verify Server is Running:**
   - Server should start on `http://localhost:5000`
   - You should see: `Server running on port 5000`
   - You should see: `MongoDB Connected: ...`

## Troubleshooting

### Error: Cannot connect to server
- Make sure backend server is running on port 5000
- Check if MongoDB is running (if using local MongoDB)
- Verify `.env` file has correct `DATABASE_URL`

### CORS Error
- Make sure frontend is running on `http://localhost:3000`
- Check `CORS_ORIGIN` in `.env` file matches frontend URL

### MongoDB Connection Error
- Verify MongoDB is running
- Check `DATABASE_URL` in `.env` file
- For MongoDB Atlas, make sure IP is whitelisted

## API Endpoints

- `POST /api/auth/signup` - Create new user
- `POST /api/auth/login` - Login user
- `GET /api/channels` - Get all channels
- `POST /api/channels` - Create channel
- `GET /api/channels/:channelId/messages` - Get messages
- `POST /api/channels/:channelId/messages` - Send message
- `GET /api/users/online` - Get online users

