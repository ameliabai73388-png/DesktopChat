window.ChatSocket = (function() {
  let socket = null;
  const handlers = {};

  function connect() {
    socket = io();

    socket.on('connect', () => {
      if (handlers['connect']) handlers['connect']();
    });

    socket.on('disconnect', () => {
      if (handlers['disconnect']) handlers['disconnect']();
    });

    ['user:joined', 'user:list', 'user:left', 'message:new', 'message:private:new', 'room:created', 'room:joined', 'typing:update', 'typing:stop'].forEach(evt => {
      socket.on(evt, (data) => {
        if (handlers[evt]) handlers[evt](data);
      });
    });
  }

  function on(event, callback) {
    handlers[event] = callback;
  }

  function join(username, avatar) {
    if (socket) socket.emit('user:join', { username, avatar });
  }

  function sendMessage(roomId, content, type = 'text', fileName = null) {
    if (socket) socket.emit('message:send', { roomId, content, type, fileName });
  }

  function sendPrivate(toUserId, content, type = 'text', fileName = null) {
    if (socket) socket.emit('message:private', { to: toUserId, content, type, fileName });
  }

  function createRoom(name, description) {
    if (socket) socket.emit('room:create', { name, description });
  }

  function joinRoom(roomId) {
    if (socket) socket.emit('room:join', { roomId });
  }

  function startTyping(target) {
    if (socket) socket.emit('typing:start', target);
  }

  function stopTyping(target) {
    if (socket) socket.emit('typing:stop', target);
  }

  return { connect, on, join, sendMessage, sendPrivate, createRoom, joinRoom, startTyping, stopTyping };
})();
