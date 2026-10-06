import mongoose from 'mongoose';
import User from './user.js';

const coordinatorSchema = new mongoose.Schema({});

const Coordinator = User.discriminator('Coordinator', coordinatorSchema, 'coordinator');

export default Coordinator;