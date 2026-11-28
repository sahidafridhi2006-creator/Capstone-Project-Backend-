require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const mongoose = require('mongoose');
const { Server } = require('socket.io');
const { Auction } = require('./models');
const { authRouter, auctionRouter, adminRouter } = require('./routes');

const origin = process.env.CLIENT_URL || 'http://localhost:5173';
const app = express();
app.use(cors({ origin }));
app.use(express.json());
const server = http.createServer(app);
const io = new Server(server, { cors: { origin } });
app.set('io', io);

io.on('connection', (s) => {
  s.on('join', (id) => s.join(String(id)));
  s.on('leave', (id) => s.leave(String(id)));
});

app.use('/api/auth', authRouter);
app.use('/api/auctions', auctionRouter);
app.use('/api/admin', adminRouter);

// The server alone decides winners: every second, close auctions whose time is up.
async function closeExpired() {
  const due = await Auction.find({ status: 'active', endTime: { $lte: new Date() } });
  for (const a of due) {
    const r = await Auction.findOneAndUpdate(
      { _id: a._id, status: 'active' },
      { status: 'ended', winner: a.highestBidder || null, finalPrice: a.highestBidder ? a.currentBid : null },
      { new: true }
    ).populate('winner', 'name');
    if (r) io.to(String(r._id)).emit('auction:ended', { id: r._id, winner: r.winner?.name || null, finalPrice: r.finalPrice });
  }
}

mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/bidzone').then(() => {
  setInterval(() => closeExpired().catch(console.error), 1000);
  server.listen(process.env.PORT || 5000, () => console.log('BidZone API on port ' + (process.env.PORT || 5000)));
}).catch((e) => { console.error('MongoDB connection failed:', e.message); process.exit(1); });
