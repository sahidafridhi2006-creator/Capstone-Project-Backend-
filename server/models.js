const mongoose = require('mongoose');
const { Schema } = mongoose;
const ref = (m) => ({ type: Schema.Types.ObjectId, ref: m });

const User = mongoose.model('User', new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['seller', 'bidder', 'admin'], default: 'bidder' },
}, { timestamps: true }));

const Auction = mongoose.model('Auction', new Schema({
  title: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  category: { type: String, required: true, trim: true },
  imageUrl: { type: String, default: '' },
  startingPrice: { type: Number, required: true, min: 1 },
  currentBid: { type: Number, required: true },
  highestBidder: ref('User'),
  seller: { ...ref('User'), required: true },
  endTime: { type: Date, required: true },
  status: { type: String, enum: ['active', 'ended'], default: 'active' },
  winner: ref('User'),
  finalPrice: Number,
}, { timestamps: true }));

const Bid = mongoose.model('Bid', new Schema({
  auction: { ...ref('Auction'), required: true, index: true },
  bidder: { ...ref('User'), required: true },
  amount: { type: Number, required: true },
}, { timestamps: true }));

module.exports = { User, Auction, Bid };
