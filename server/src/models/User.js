import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    // lowercase and trim run on save; the unique index below then makes "A@x.com" and "a@x.com" collide.
    email: { type: String, required: true, trim: true, lowercase: true },
    // select:false keeps the hash out of every query unless the caller asks for it by name.
    passwordHash: { type: String, required: true, select: false },
  },
  { timestamps: true },
);

userSchema.index({ email: 1 }, { unique: true });

export const User = mongoose.model('User', userSchema);
