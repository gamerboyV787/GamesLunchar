const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(express.static(path.join(__dirname, 'public')));

// Room management
const rooms = new Map(); // roomCode -> { players: [socket1, socket2], game, state }

function generateCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

io.on('connection', (socket) => {
  console.log('Player connected:', socket.id);

  // Create a new room
  socket.on('create-room', ({ game }) => {
    let code;
    do { code = generateCode(); } while (rooms.has(code));

    rooms.set(code, {
      code,
      game,
      players: [socket.id],
      sockets: { [socket.id]: socket },
      state: 'waiting'
    });

    socket.roomCode = code;
    socket.playerNum = 1;
    socket.join(code);
    socket.emit('room-created', { code, playerNum: 1 });
    console.log(`Room ${code} created for game: ${game}`);
  });

  // Join an existing room
  socket.on('join-room', ({ code, game }) => {
    const room = rooms.get(code);
    if (!room) {
      socket.emit('join-error', { message: 'Room not found!' });
      return;
    }
    if (room.players.length >= 2) {
      socket.emit('join-error', { message: 'Room is full!' });
      return;
    }
    if (room.game !== game) {
      socket.emit('join-error', { message: 'Wrong game for this room!' });
      return;
    }

    room.players.push(socket.id);
    room.sockets[socket.id] = socket;
    room.state = 'playing';

    socket.roomCode = code;
    socket.playerNum = 2;
    socket.join(code);

    socket.emit('room-joined', { code, playerNum: 2 });
    // Notify host that opponent joined
    io.to(code).emit('game-start', { playerNums: { [room.players[0]]: 1, [room.players[1]]: 2 } });
    console.log(`Room ${code}: Player 2 joined`);
  });

  // Relay game inputs / state between players
  socket.on('game-input', (data) => {
    const code = socket.roomCode;
    if (!code) return;
    // Send to all others in room
    socket.to(code).emit('opponent-input', { ...data, from: socket.playerNum });
  });

  // Generic state sync
  socket.on('game-state', (data) => {
    const code = socket.roomCode;
    if (!code) return;
    socket.to(code).emit('opponent-state', { ...data, from: socket.playerNum });
  });

  // Chat / ping
  socket.on('ping-room', () => {
    const code = socket.roomCode;
    if (code) socket.to(code).emit('pong-room');
  });

  // Disconnect
  socket.on('disconnect', () => {
    const code = socket.roomCode;
    if (code && rooms.has(code)) {
      socket.to(code).emit('opponent-disconnected');
      const room = rooms.get(code);
      room.players = room.players.filter(id => id !== socket.id);
      if (room.players.length === 0) {
        rooms.delete(code);
        console.log(`Room ${code} deleted`);
      }
    }
    console.log('Player disconnected:', socket.id);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`GamesLunchar server running on http://localhost:${PORT}`);
});
