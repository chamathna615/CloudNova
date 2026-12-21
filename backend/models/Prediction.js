const mongoose = require('mongoose');

const predictionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  location: { type: String, trim: true, maxlength: 60, default: '' },
  input: {
    temperature: Number,
    unit: { type: String, enum: ['c', 'f'] },
    humidity: Number,
    pressure: Number,
    windSpeed: Number,
    uvIndex: Number
  },
  result: mongoose.Schema.Types.Mixed
}, { timestamps: true });

module.exports = mongoose.model('Prediction', predictionSchema);
