const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 1e6
});

app.use(express.static('public'));

// Password per l'area riservata (modificabile qui o dalle impostazioni di Render)
const PRIVATE_PASSWORD = process.env.PRIVATE_PASSWORD || 'IU4DKN';

// Canali Area Pubblica: 40 Simplex (CH 1 - CH 40) + 3 Multiplex (CH 41 - CH 43)
const publicChannels = {};
for (let i = 1; i <= 40; i++) {
  publicChannels[i] = {
    name: `CH ${i} - Simplex`,
    mode: 'simplex',
    speaker: null,
    activeSpeakers: new Set(),
    listeners: new Set()
  };
}
for (let i = 41; i <= 43; i++) {
  publicChannels[i] = {
    name: `CH ${i} - Multiplex (Full Duplex)`,
    mode: 'multiplex',
    speaker: null,
    activeSpeakers: new Set(),
    listeners: new Set()
  };
}

// Canali Area Riservata: 5 Simplex + 2 Multiplex
const privateChannels = {
  1: { name: 'PRIV 1 - Riservato 1 (Simplex)', mode: 'simplex', speaker: null, activeSpeakers: new Set(), listeners: new Set() },
  2: { name: 'PRIV 2 - Riservato 2 (Simplex)', mode: 'simplex', speaker: null, activeSpeakers: new Set(), listeners: new Set() },
  3: { name: 'PRIV 3 - Riservato 3 (Simplex)', mode: 'simplex', speaker: null, activeSpeakers: new Set(), listeners: new Set() },
  4: { name: 'PRIV 4 - Riservato 4 (Simplex)', mode: 'simplex', speaker: null, activeSpeakers: new Set(), listeners: new Set() },
  5: { name: 'PRIV 5 - Riservato 5 (Simplex)', mode: 'simplex', speaker: null, activeSpeakers: new Set(), listeners: new Set() },
  6: { name: 'PRIV 6 - Duplex 1 (Multiplex)', mode: 'multiplex', speaker: null, activeSpeakers: new Set(), listeners: new Set() },
  7: { name: 'PRIV 7 - Duplex 2 (Multiplex)', mode: 'multiplex', speaker: null, activeSpeakers: new Set(), listeners: new Set() }
};

function getChannelsMap(zone) {
  return zone === 'private' ? privateChannels : publicChannels;
}

function broadcastZoneActivity(zone) {
  const map = getChannelsMap(zone);
  const status = {};
  for (const id in map) {
    status[id] = {
      talking: map[id].activeSpeakers.size > 0,
      count: map[id].listeners.size
    };
  }
  io.to(`zone-${zone}`).emit('all-channels-activity', status);
}

io.on('connection', (socket) => {
  let currentZone = null;
  let currentChannel = null;
  let isAuthenticated = false;

  function leaveCurrentChannel() {
    if (!currentZone || !currentChannel) return;
    const map = getChannelsMap(currentZone);
    const ch = map[currentChannel];
    if (ch) {
      socket.leave(`room-${currentZone}-${currentChannel}`);
      ch.listeners.delete(socket.id);
      ch.activeSpeakers.delete(socket.id);
      if (ch.speaker === socket.id) {
        ch.speaker = null;
        io.to(`room-${currentZone}-${currentChannel}`).emit('channel-status', { speaker: null });
      }
      broadcastZoneActivity(currentZone);
    }
    currentChannel = null;
  }

  socket.on('enter-public', () => {
    leaveCurrentChannel();
    if (currentZone) socket.leave(`zone-${currentZone}`);
    currentZone = 'public';
    socket.join('zone-public');
    socket.emit('zone-entered', { zone: 'public' });
    broadcastZoneActivity('public');
  });

  socket.on('enter-private', (password) => {
    if (String(password).trim() === PRIVATE_PASSWORD) {
      isAuthenticated = true;
      leaveCurrentChannel();
      if (currentZone) socket.leave(`zone-${currentZone}`);
      currentZone = 'private';
      socket.join('zone-private');
      socket.emit('zone-entered', { zone: 'private' });
      broadcastZoneActivity('private');
    } else {
      socket.emit('auth-error', 'Password errata! Accesso negato.');
    }
  });

  socket.on('leave-zone', () => {
    leaveCurrentChannel();
    if (currentZone) {
      socket.leave(`zone-${currentZone}`);
      currentZone = null;
    }
  });

  socket.on('join-channel', (channelId) => {
    if (!currentZone) return;
    if (currentZone === 'private' && !isAuthenticated) return;

    const map = getChannelsMap(currentZone);
    if (!map[channelId]) return;

    leaveCurrentChannel();

    currentChannel = channelId;
    socket.join(`room-${currentZone}-${channelId}`);
    map[channelId].listeners.add(socket.id);

    socket.emit('channel-info', {
      name: map[channelId].name,
      mode: map[channelId].mode,
      speaker: map[channelId].speaker
    });

    broadcastZoneActivity(currentZone);
  });

  socket.on('start-talking', () => {
    if (!currentZone || !currentChannel) return;
    if (currentZone === 'private' && !isAuthenticated) return;

    const ch = getChannelsMap(currentZone)[currentChannel];
    if (ch.mode === 'simplex') {
      if (!ch.speaker) {
        ch.speaker = socket.id;
        ch.activeSpeakers.add(socket.id);
        io.to(`room-${currentZone}-${currentChannel}`).emit('channel-status', { speaker: socket.id });
        broadcastZoneActivity(currentZone);
      }
    } else {
      ch.activeSpeakers.add(socket.id);
      broadcastZoneActivity(currentZone);
    }
  });

  socket.on('stop-talking', () => {
    if (!currentZone || !currentChannel) return;
    const ch = getChannelsMap(currentZone)[currentChannel];
    ch.activeSpeakers.delete(socket.id);
    if (ch.mode === 'simplex' && ch.speaker === socket.id) {
      ch.speaker = null;
      io.to(`room-${currentZone}-${currentChannel}`).emit('channel-status', { speaker: null });
    }
    broadcastZoneActivity(currentZone);
  });

  socket.on('audio-data', (audioChunk) => {
    if (!currentZone || !currentChannel) return;
    if (currentZone === 'private' && !isAuthenticated) return;

    const ch = getChannelsMap(currentZone)[currentChannel];
    if (ch.mode === 'multiplex' || ch.speaker === socket.id) {
      socket.to(`room-${currentZone}-${currentChannel}`).emit('audio-data', audioChunk);
    }
  });

  // Inoltra il Roger Beep Morse K solo nell'area pubblica
  socket.on('roger-beep', () => {
    if (currentZone === 'public' && currentChannel) {
      socket.to(`room-${currentZone}-${currentChannel}`).emit('roger-beep');
    }
  });

  socket.on('disconnect', () => {
    leaveCurrentChannel();
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`CB Server attivo sulla porta ${PORT}`));





