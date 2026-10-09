import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import scheduleRoutes from './routes/schedule-routes.js';
import connectDB from './config/db.js';
import './models/index.js';
import authRoutes from './routes/auth-routes.js';
import scheduleTemplateRoutes from './routes/schedule-template-routes.js';

// Load env vars
dotenv.config();

// Connect to Database
connectDB();

const app = express();

// Middleware
// credentials: true lets the React app send the login cookie
app.use(cors({ origin: process.env.CLIENT_URL || 'http://127.0.0.1:5173', credentials: true }));
app.use(express.json());
app.use(cookieParser());
// Schedule views (reqs 31-33), mounted after the cookie parser that protect needs
app.use('/api/schedules', scheduleRoutes);

// Health Check Route
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'Server is running',
    timestamp: new Date().toISOString()
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/schedule-templates', scheduleTemplateRoutes);

const PORT = process.env.PORT || 5001;

app.listen(PORT, () => {
  console.log(`Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
});