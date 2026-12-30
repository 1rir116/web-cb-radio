const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

// Configurazione canali: 1-3 Simplex, 4-5 Multiplex
const channels = {
  1: { name: 'CH 1 - Emergenza (Simplex)', mode: 'simplex', speaker: null },
  2: { name: 'CH 2 - Camionisti (Simplex)', mode: 'simplex', speaker: null },
  3: { name: 'CH 3 - Libero (Simplex)', mode: 'simplex', speaker: null },
  4: { name: 'CH 4 - Gruppo A (Multiplex)', mode: 'multiplex', speaker: null },
  5: { name: 'CH 5 - Gruppo B (Multiplex)', mode: 'multiplex', speaker: null }
};

io.on('connection', (socket) => {
  let currentChannel = null;

  socket.on('join-channel', (channelId) => {
    if (currentChannel) {
      socket.leave(`ch-${currentChannel}`);
      if (channels[currentChannel].speaker === socket.id) {
        channels[currentChannel].speaker = null;
        io.to(`ch-${currentChannel}`).emit('channel-status', { speaker: null });
      }
      socket.to(`ch-${currentChannel}`).emit('user-left', socket.id);
    }

    currentChannel = channelId;
    socket.join(`ch-${channelId}`);
    socket.emit('channel-info', channels[channelId]);
    socket.to(`ch-${channelId}`).emit('user-joined', socket.id);
  });

  // Richiesta di parlare (PTT)
  socket.on('start-talking', () => {
    if (!currentChannel) return;
    const ch = channels[currentChannel];

    if (ch.mode === 'simplex') {
      if (!ch.speaker) {
        ch.speaker = socket.id;
        io.to(`ch-${currentChannel}`).emit('channel-status', { speaker: socket.id });
      }
    } else {
      // In multiplex tutti possono parlare liberamente
      socket.emit('can-talk', true);
    }
  });

  socket.on('stop-talking', () => {
    if (!currentChannel) return;
    const ch = channels[currentChannel];

    if (ch.mode === 'simplex' && ch.speaker === socket.id) {
      ch.speaker = null;
      io.to(`ch-${currentChannel}`).emit('channel-status', { speaker: null });
    }
  });

  // Segnalazione WebRTC
  socket.on('signal', ({ to, data }) => {
    io.to(to).emit('signal', { from: socket.id, data });
  });

  socket.on('disconnect', () => {
    if (currentChannel && channels[currentChannel].speaker === socket.id) {
      channels[currentChannel].speaker = null;
      io.to(`ch-${currentChannel}`).emit('channel-status', { speaker: null });
    }
    if (currentChannel) {
      socket.to(`ch-${currentChannel}`).emit('user-left', socket.id);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`CB Server attivo sulla porta ${PORT}`));
