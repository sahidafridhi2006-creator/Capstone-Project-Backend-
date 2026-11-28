const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { User, Auction, Bid } = require('./models');

const auth = (roles = []) => (req, res, next) => {
  try {
    req.user = jwt.verify((req.headers.authorization || '').split(' ')[1], process.env.JWT_SECRET);
  } catch { return res.status(401).json({ message: 'Please log in first' }); }
  if (roles.length && !roles.includes(req.user.role)) return res.status(403).json({ message: 'You do not have permission for this' });
  next();
};
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => res.status(400).json({ message: e.message }));
const sign = (u) => jwt.sign({ id: u._id, role: u.role, name: u.name }, process.env.JWT_SECRET, { expiresIn: '7d' });

// ---------- AUTH ----------
const authRouter = express.Router();
authRouter.post('/register', wrap(async (req, res) => {
  const { name, email, password, role } = req.body;
  if (!name || !email || !password || password.length < 6) throw new Error('Name, email and a password of 6+ characters are required');
  if (await User.findOne({ email: email.toLowerCase() })) throw new Error('Email is already registered');
  const finalRole = email.toLowerCase() === (process.env.ADMIN_EMAIL || '').toLowerCase() ? 'admin' : role === 'seller' ? 'seller' : 'bidder';
  const u = await User.create({ name, email, password: await bcrypt.hash(password, 10), role: finalRole });
  res.status(201).json({ token: sign(u), user: { id: u._id, name: u.name, role: u.role } });
}));
authRouter.post('/login', wrap(async (req, res) => {
  const u = await User.findOne({ email: (req.body.email || '').toLowerCase() });
  if (!u || !(await bcrypt.compare(req.body.password || '', u.password))) return res.status(401).json({ message: 'Wrong email or password' });
  res.json({ token: sign(u), user: { id: u._id, name: u.name, role: u.role } });
}));

// ---------- AUCTIONS ----------
const auctionRouter = express.Router();
const populate = (q) => q.populate('seller', 'name').populate('highestBidder', 'name').populate('winner', 'name');

auctionRouter.get('/', wrap(async (req, res) => {
  const { category, status, q } = req.query;
  const f = {};
  if (category) f.category = category;
  if (status) f.status = status;
  if (q) f.title = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const list = await populate(Auction.find(f).sort({ status: 1, endTime: 1 }));
  const categories = await Auction.distinct('category');
  res.json({ auctions: list, categories, serverTime: Date.now() });
}));
auctionRouter.get('/mine', auth(['seller']), wrap(async (req, res) => {
  res.json(await populate(Auction.find({ seller: req.user.id }).sort({ createdAt: -1 })));
}));
auctionRouter.get('/:id', wrap(async (req, res) => {
  const a = await populate(Auction.findById(req.params.id));
  if (!a) return res.status(404).json({ message: 'Auction not found' });
  res.json({ auction: a, serverTime: Date.now() });
}));
auctionRouter.post('/', auth(['seller']), wrap(async (req, res) => {
  const { title, description, category, imageUrl, startingPrice, endTime } = req.body;
  if (new Date(endTime) <= new Date()) throw new Error('End time must be in the future');
  const a = await Auction.create({ title, description, category, imageUrl, startingPrice, currentBid: startingPrice, endTime, seller: req.user.id });
  res.status(201).json(a);
}));
auctionRouter.put('/:id', auth(['seller', 'admin']), wrap(async (req, res) => {
  const a = await Auction.findById(req.params.id);
  if (!a) return res.status(404).json({ message: 'Auction not found' });
  if (req.user.role !== 'admin' && String(a.seller) !== req.user.id) return res.status(403).json({ message: 'Not your auction' });
  if (a.status === 'ended' || a.highestBidder) throw new Error('Auctions with bids or already ended cannot be edited');
  const { title, description, category, imageUrl, startingPrice, endTime } = req.body;
  if (new Date(endTime) <= new Date()) throw new Error('End time must be in the future');
  Object.assign(a, { title, description, category, imageUrl, startingPrice, currentBid: startingPrice, endTime });
  res.json(await a.save());
}));
auctionRouter.delete('/:id', auth(['seller', 'admin']), wrap(async (req, res) => {
  const a = await Auction.findById(req.params.id);
  if (!a) return res.status(404).json({ message: 'Auction not found' });
  if (req.user.role !== 'admin' && String(a.seller) !== req.user.id) return res.status(403).json({ message: 'Not your auction' });
  if (req.user.role !== 'admin' && a.highestBidder) throw new Error('Auctions with bids cannot be deleted');
  await Bid.deleteMany({ auction: a._id });
  await a.deleteOne();
  res.json({ ok: true });
}));

// Bid history (newest first)
auctionRouter.get('/:id/bids', wrap(async (req, res) => {
  const bids = await Bid.find({ auction: req.params.id }).sort({ createdAt: -1 }).limit(100).populate('bidder', 'name');
  res.json(bids.map((b) => ({ id: b._id, amount: b.amount, bidder: b.bidder?.name, createdAt: b.createdAt })));
}));

// Place a bid: validated and applied atomically so two simultaneous bids cannot both win
auctionRouter.post('/:id/bids', auth(['bidder']), wrap(async (req, res) => {
  const amount = Number(req.body.amount);
  if (!Number.isFinite(amount)) throw new Error('Enter a valid amount');
  const now = new Date();
  const a = await Auction.findOneAndUpdate(
    { _id: req.params.id, status: 'active', endTime: { $gt: now }, currentBid: { $lt: amount }, seller: { $ne: req.user.id } },
    { currentBid: amount, highestBidder: req.user.id },
    { new: true }
  );
  if (!a) {
    const cur = await Auction.findById(req.params.id);
    if (!cur) return res.status(404).json({ message: 'Auction not found' });
    if (String(cur.seller) === req.user.id) throw new Error('You cannot bid on your own item');
    if (cur.status === 'ended' || cur.endTime <= now) throw new Error('This auction has ended');
    throw new Error(`Your bid must be higher than ₹${cur.currentBid}`);
  }
  const bid = await Bid.create({ auction: a._id, bidder: req.user.id, amount });
  const payload = { id: bid._id, auctionId: a._id, amount, bidder: req.user.name, createdAt: bid.createdAt };
  req.app.get('io').to(String(a._id)).emit('bid:new', payload);
  res.status(201).json(payload);
}));

// ---------- ADMIN ----------
const adminRouter = express.Router();
adminRouter.get('/stats', auth(['admin']), wrap(async (req, res) => {
  const byCategory = await Auction.aggregate([
    { $match: { status: 'ended', winner: { $ne: null } } },
    { $group: { _id: '$category', sold: { $sum: 1 }, revenue: { $sum: '$finalPrice' }, avgPrice: { $avg: '$finalPrice' } } },
    { $sort: { revenue: -1 } },
  ]);
  const totals = {
    users: await User.countDocuments(), auctions: await Auction.countDocuments(),
    active: await Auction.countDocuments({ status: 'active' }), bids: await Bid.countDocuments(),
  };
  const topBidders = await Bid.aggregate([
    { $group: { _id: '$bidder', bids: { $sum: 1 }, highest: { $max: '$amount' } } },
    { $sort: { bids: -1 } }, { $limit: 5 },
    { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'u' } },
    { $project: { bids: 1, highest: 1, name: { $arrayElemAt: ['$u.name', 0] } } },
  ]);
  res.json({ byCategory, totals, topBidders });
}));
adminRouter.get('/users', auth(['admin']), wrap(async (req, res) => res.json(await User.find().select('-password').sort({ createdAt: -1 }))));

module.exports = { authRouter, auctionRouter, adminRouter };
