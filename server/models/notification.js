import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    message: { type: String, required: true, trim: true },
    isRead: { type: Boolean, default: false },
    // The page the notification is about. In-app paths only, so a notification can't send users off-site
    link: { type: String, trim: true, default: null, match: [/^\/(?!\/)\S*$/, 'A notification link must be an in-app path'] },
  },
  { timestamps: true }
);

notificationSchema.index({ userId: 1, createdAt: -1 });

const Notification = mongoose.model('Notification', notificationSchema);

export default Notification;