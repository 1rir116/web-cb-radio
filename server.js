const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 1e6 // Permette pacchetti audio fluidi
});

app.use(express.static('public'));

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

  // Inoltro diretto dell'audio via HTTPS/WebSocket (aggira firewall aziendali)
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

