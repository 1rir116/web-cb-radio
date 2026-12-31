const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 1e6
});

app.use(express.static('public'));

// Configurazione: Canali 1-10 Simplex, Canali 11-13 Multiplex (Full Duplex)
const channels = {
  1:  { name: 'CH 1 - Emeissione (Simplex)', mode: 'simplex', speaker: null },
  2:  { name: 'CH 2 - libero 2 (Simplex)', mode: 'simplex', speaker: null },
  3:  { name: 'CH 3 - Libero 3 (Simplex)', mode: 'simplex', speaker: null },
  4:  { name: 'CH 4 - Libero 4 (Simplex)', mode: 'simplex', speaker: null },
  5:  { name: 'CH 5 - Libero 5 (Simplex)', mode: 'simplex', speaker: null },
  6:  { name: 'CH 6 - Libero 6 (Simplex)', mode: 'simplex', speaker: null },
  7:  { name: 'CH 7 - Libero 7 (Simplex)', mode: 'simplex', speaker: null },
  8:  { name: 'CH 8 - Libero 8 (Simplex)', mode: 'simplex', speaker: null },
  9:  { name: 'CH 9 - libero 9  (Simplex)', mode: 'simplex', speaker: null },
  10: { name: 'CH 10 - Libero 10 (Simplex)', mode: 'simplex', speaker: null },
  11: { name: 'CH 11 - Gruppo A (Multiplex)', mode: 'multiplex', speaker: null },
  12: { name: 'CH 12 - Gruppo B (Multiplex)', mode: 'multiplex', speaker: null },
  13: { name: 'CH 13 - Gruppo C (Multiplex)', mode: 'multiplex', speaker: null }
};

io.on('connection', (socket) => {
  let currentChannel = null;

  socket.on('join-channel', (channelId) => {
    if (!channels[channelId]) return;

    if (currentChannel) {
      socket.leave(`ch-${currentChannel}`);
      if (channels[currentChannel].speaker === socket.id) {
        channels[currentChannel].speaker = null;
        io.to(`ch-${currentChannel}`).emit('channel-status', { speaker: null });
      }
    }

    currentChannel = channelId;
    socket.join(`ch-${channelId}`);
    socket.emit('channel-info', channels[channelId]);
  });

  socket.on('start-talking', () => {
    if (!currentChannel) return;
    const ch = channels[currentChannel];

    if (ch.mode === 'simplex') {
      if (!ch.speaker) {
        ch.speaker = socket.id;
        io.to(`ch-${currentChannel}`).emit('channel-status', { speaker: socket.id });
      }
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

  socket.on('audio-data', (audioChunk) => {
    if (!currentChannel) return;
    const ch = channels[currentChannel];
    if (ch.mode === 'multiplex' || ch.speaker === socket.id) {
      socket.to(`ch-${currentChannel}`).emit('audio-data', audioChunk);
    }
  });

  socket.on('disconnect', () => {
    if (currentChannel && channels[currentChannel].speaker === socket.id) {
      channels[currentChannel].speaker = null;
      io.to(`ch-${currentChannel}`).emit('channel-status', { speaker: null });
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`CB Server attivo sulla porta ${PORT}`));

