import mongoose from 'mongoose';
import User from './user.js';

const advisorSchema = new mongoose.Schema({
  inAdvisingSystem: { type: Boolean, default: false },
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Coordinator', default: null },
  addedAt: { type: Date, default: null },
});

const Advisor = User.discriminator('Advisor', advisorSchema, 'advisor');

export default Advisor;