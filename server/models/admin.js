import mongoose from 'mongoose';
import User from './user.js';

const adminSchema = new mongoose.Schema({});

const Admin = User.discriminator('Admin', adminSchema, 'admin');

export default Admin;