# BidZone – Online Auction Platform (MERN + Socket.io)

Roles: seller, bidder, admin. Collections: User, Auction, Bid.

## Run it
Needs Node 18+ and MongoDB running locally (or an Atlas URI).

    cd server && cp .env.example .env && npm install && npm run dev
    cd client && cp .env.example .env && npm install && npm run dev

Open http://localhost:5173

## Try it
1. Sign up with the email in `ADMIN_EMAIL` (.env) to become admin.
2. Sign up a seller → "List an item" (set the end time a few minutes ahead).
3. Sign up a bidder in another browser/incognito window → bid; watch both windows update live.
4. When the timer hits zero the server closes the auction and picks the winner.
5. Admin → category-wise sales and top bidders (MongoDB aggregation).

## Where each requirement lives
- Auction CRUD: server/routes.js (auctionRouter)
- Bid validation (atomic, must exceed current bid): POST /api/auctions/:id/bids
- Real-time updates: server/server.js (socket.io) + client/src/pages.jsx (Detail)
- Server-side winner: closeExpired() in server/server.js
- Aggregation: GET /api/admin/stats

<img width="1917" height="1028" alt="Screenshot 2026-11-28 215145" src="https://github.com/user-attachments/assets/898c051e-c7de-4311-a84e-7f6b2801091b" />
