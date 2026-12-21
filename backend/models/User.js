const mongoose = require('mongoose');

// A saved city. Stored with exact coordinates so it reloads without re-geocoding.
const favoriteSchema = new mongoose.Schema({
  key: { type: String, required: true },
  name: { type: String, required: true, maxlength: 60 },
  lat: { type: Number, required: true },
  lon: { type: Number, required: true }
}, { _id: false });

const userSchema = new mongoose.Schema({
  googleId: { type: String, required: true, unique: true },
  email: { type: String, required: true },
  name: String,
  picture: String,
  lastLoginAt: Date,
  favorites: { type: [favoriteSchema], default: [] }
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);
