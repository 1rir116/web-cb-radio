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
  1:  { name: 'CH 1 - Libero 1 (Simplex)', short: 'CH 1', mode: 'simplex', speaker: null, activeSpeakers: new Set() },
  2:  { name: 'CH 2 - Libero 2 (Simplex)', short: 'CH 2', mode: 'simplex', speaker: null, activeSpeakers: new Set() },
  3:  { name: 'CH 3 - Libero 3 (Simplex)', short: 'CH 3', mode: 'simplex', speaker: null, activeSpeakers: new Set() },
  4:  { name: 'CH 4 - Libero 4 (Simplex)', short: 'CH 4', mode: 'simplex', speaker: null, activeSpeakers: new Set() },
  5:  { name: 'CH 5 - Libero 5 (Simplex)', short: 'CH 5', mode: 'simplex', speaker: null, activeSpeakers: new Set() },
  6:  { name: 'CH 6 - Libero 6 (Simplex)', short: 'CH 6', mode: 'simplex', speaker: null, activeSpeakers: new Set() },
  7:  { name: 'CH 7 - Libero 7 (Simplex)', short: 'CH 7', mode: 'simplex', speaker: null, activeSpeakers: new Set() },
  8:  { name: 'CH 8 - Libero 8 (Simplex)', short: 'CH 8', mode: 'simplex', speaker: null, activeSpeakers: new Set() },
  9:  { name: 'CH 9 - Libero 9e (Simplex)', short: 'CH 9', mode: 'simplex', speaker: null, activeSpeakers: new Set() },
  10: { name: 'CH 10 - Libero 10 (Simplex)', short: 'CH 10', mode: 'simplex', speaker: null, activeSpeakers: new Set() },
  11: { name: 'CH 11 - Gruppo A (Multiplex)', short: 'CH 11', mode: 'multiplex', speaker: null, activeSpeakers: new Set() },
  12: { name: 'CH 12 - Gruppo B (Multiplex)', short: 'CH 12', mode: 'multiplex', speaker: null, activeSpeakers: new Set() },
  13: { name: 'CH 13 - Gruppo C (Multiplex)', short: 'CH 13', mode: 'multiplex', speaker: null, activeSpeakers: new Set() }
};

function broadcastAllChannelsActivity() {
  const activity = {};
  for (const id in channels) {
    activity[id] = channels[id].activeSpeakers.size > 0;
  }
  io.emit('all-channels-activity', activity);
}

io.on('connection', (socket) => {
  let currentChannel = null;

  // Invia subito lo stato di attività di tutti i 13 canali
  broadcastAllChannelsActivity();

  socket.on('join-channel', (channelId) => {
    if (!channels[channelId]) return;

    if (currentChannel) {
      socket.leave(`ch-${currentChannel}`);
      channels[currentChannel].activeSpeakers.delete(socket.id);
      if (channels[currentChannel].speaker === socket.id) {
        channels[currentChannel].speaker = null;
        io.to(`ch-${currentChannel}`).emit('channel-status', { speaker: null });
      }
      broadcastAllChannelsActivity();
    }

    currentChannel = channelId;
    socket.join(`ch-${channelId}`);
    socket.emit('channel-info', {
      name: channels[channelId].name,
      mode: channels[channelId].mode,
      speaker: channels[channelId].speaker
    });
  });

  socket.on('start-talking', () => {
    if (!currentChannel) return;
    const ch = channels[currentChannel];

    if (ch.mode === 'simplex') {
      if (!ch.speaker) {
        ch.speaker = socket.id;
        ch.activeSpeakers.add(socket.id);
        io.to(`ch-${currentChannel}`).emit('channel-status', { speaker: socket.id });
        broadcastAllChannelsActivity();
      }
    } else {
      ch.activeSpeakers.add(socket.id);
      broadcastAllChannelsActivity();
    }
  });

  socket.on('stop-talking', () => {
    if (!currentChannel) return;
    const ch = channels[currentChannel];

    ch.activeSpeakers.delete(socket.id);
    if (ch.mode === 'simplex' && ch.speaker === socket.id) {
      ch.speaker = null;
      io.to(`ch-${currentChannel}`).emit('channel-status', { speaker: null });
    }
    broadcastAllChannelsActivity();
  });

  socket.on('audio-data', (audioChunk) => {
    if (!currentChannel) return;
    const ch = channels[currentChannel];
    if (ch.mode === 'multiplex' || ch.speaker === socket.id) {
      socket.to(`ch-${currentChannel}`).emit('audio-data', audioChunk);
    }
  });

  socket.on('disconnect', () => {
    if (currentChannel) {
      channels[currentChannel].activeSpeakers.delete(socket.id);
      if (channels[currentChannel].speaker === socket.id) {
        channels[currentChannel].speaker = null;
        io.to(`ch-${currentChannel}`).emit('channel-status', { speaker: null });
      }
      broadcastAllChannelsActivity();
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`CB Server attivo sulla porta ${PORT}`));


