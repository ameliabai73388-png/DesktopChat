window.ChatSocket = (function() {
  let socket = null;
  const handlers = {};

  function connect() {
    socket = io('https://desktopchat-1pel.onrender.com');

    socket.on('connect', () => {
      if (handlers['connect']) handlers['connect']();
    });

    socket.on('disconnect', () => {
      if (handlers['disconnect']) handlers['disconnect']();
    });

    [
      'auth:register:res', 'auth:login:res', 'auth:logout:res',
      'user:joined', 'user:list', 'user:left',
      'message:new', 'message:private:new',
      'room:created', 'room:joined',
      'typing:update', 'typing:stop'
    ].forEach(evt => {
      socket.on(evt, (data) => {
        if (handlers[evt]) handlers[evt](data);
      });
    });
  }

  function on(event, callback) {
    handlers[event] = callback;
  }

  function register(username, password, avatar) {
    if (socket) socket.emit('auth:register', { username, password, avatar });
  }

  function login(username, password) {
    if (socket) socket.emit('auth:login', { username, password });
  }

  function logout() {
    if (socket) socket.emit('auth:logout');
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

  return { connect, on, register, login, logout, sendMessage, sendPrivate, createRoom, joinRoom, startTyping, stopTyping };
})();
