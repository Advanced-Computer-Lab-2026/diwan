import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import connectDB from './config/db.js';
// Register every role before any User query, otherwise the discriminator key `role` is missing.
import './models/admin.js';
import './models/advisor.js';
import './models/coordinator.js';
import './models/student.js';
import authRoutes from './routes/auth-routes.js';
import courseRoutes from './routes/course-routes.js';
import termRoutes from './routes/term-routes.js';
import errorHandler from './middleware/error-handler.js';

// Load env vars
dotenv.config();

// Connect to Database
connectDB();

const app = express();

// The browser app runs on 127.0.0.1:5173 and sends the login cookie, so the origin must be explicit.
const clientUrl = process.env.CLIENT_URL || 'http://127.0.0.1:5173';
app.use(cors({ origin: clientUrl, credentials: true }));
app.use(express.json());

app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'Server is running',
    timestamp: new Date().toISOString()
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/courses', courseRoutes);
app.use('/api/terms', termRoutes);
app.use(errorHandler);

const PORT = process.env.PORT || 5001;

app.listen(PORT, () => {
  console.log(`Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
});
