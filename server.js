const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const os = require('os');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
  }
});

const PORT = process.env.PORT || 3000;

// 静态文件支持
app.use(express.static(path.join(__dirname, 'public')));

// 内存数据结构
const users = new Map();        // socketId → UserObj
const rooms = new Map();        // roomId → RoomObj  
const messages = new Map();     // roomId → MessageObj[]
const privateMessages = new Map(); // chatKey → MessageObj[]

// 辅助函数
const generateId = () => Date.now().toString(36) + Math.random().toString(36).substring(2, 7);

const getChatKey = (id1, id2) => {
  return [id1, id2].sort().join('-');
};

const createSystemMessage = (content, roomId = 'lobby') => ({
  id: generateId(),
  from: 'system',
  content,
  type: 'system',
  timestamp: new Date().toISOString(),
  roomId
});

// 初始化默认房间
rooms.set('lobby', {
  id: 'lobby',
  name: '🏠 聊天大厅',
  description: '欢迎使用 DesktopChat！公共交流聊天室',
  createdBy: 'system',
  createdAt: new Date().toISOString()
});
messages.set('lobby', []);

// Socket.IO 事件处理
io.on('connection', (socket) => {
  console.log(`🔌 新连接建立: ${socket.id}`);

  // 用户加入
  socket.on('user:join', (data) => {
    const { username, avatar } = data;
    if (!username) return;

    const userObj = {
      id: socket.id,
      username,
      avatar: avatar || '#6c5ce7',
      status: 'online',
      joinedAt: new Date().toISOString()
    };

    users.set(socket.id, userObj);
    socket.join('lobby');

    // 发送初始化数据
    const lobbyMessages = (messages.get('lobby') || []).slice(-50);
    socket.emit('user:joined', {
      user: userObj,
      rooms: Array.from(rooms.values()),
      messages: lobbyMessages
    });

    // 广播更新在线列表
    io.emit('user:list', Array.from(users.values()));

    // 系统提示消息
    const sysMsg = createSystemMessage(`🎉 ${username} 加入了聊天`, 'lobby');
    const lobbyMsgs = messages.get('lobby') || [];
    lobbyMsgs.push(sysMsg);
    io.to('lobby').emit('message:new', sysMsg);

    console.log(`👤 用户登录: ${username} (${socket.id})`);
  });

  // 发送房间消息
  socket.on('message:send', (data) => {
    const user = users.get(socket.id);
    if (!user) return;

    const { roomId, content, type = 'text', fileName } = data;
    if (!roomId || !content) return;

    const msgObj = {
      id: generateId(),
      from: {
        id: user.id,
        username: user.username,
        avatar: user.avatar
      },
      content,
      type,
      fileName,
      timestamp: new Date().toISOString(),
      roomId
    };

    if (!messages.has(roomId)) {
      messages.set(roomId, []);
    }
    const roomMsgs = messages.get(roomId);
    roomMsgs.push(msgObj);
    if (roomMsgs.length > 200) roomMsgs.shift();

    io.to(roomId).emit('message:new', msgObj);
  });

  // 发送私聊消息
  socket.on('message:private', (data) => {
    const sender = users.get(socket.id);
    if (!sender) return;

    const { to, content, type = 'text', fileName } = data;
    if (!to || !content) return;

    const chatKey = getChatKey(sender.id, to);
    const msgObj = {
      id: generateId(),
      from: {
        id: sender.id,
        username: sender.username,
        avatar: sender.avatar
      },
      to,
      content,
      type,
      fileName,
      timestamp: new Date().toISOString()
    };

    if (!privateMessages.has(chatKey)) {
      privateMessages.set(chatKey, []);
    }
    const privMsgs = privateMessages.get(chatKey);
    privMsgs.push(msgObj);
    if (privMsgs.length > 200) privMsgs.shift();

    socket.emit('message:private:new', msgObj);
    io.to(to).emit('message:private:new', msgObj);
  });

  // 创建频道
  socket.on('room:create', (data) => {
    const user = users.get(socket.id);
    if (!user) return;

    const { name, description } = data;
    if (!name) return;

    const roomId = generateId();
    const roomObj = {
      id: roomId,
      name: `# ${name}`,
      description: description || '暂无描述',
      createdBy: user.username,
      createdAt: new Date().toISOString()
    };

    rooms.set(roomId, roomObj);
    messages.set(roomId, []);
    socket.join(roomId);

    io.emit('room:created', roomObj);
    socket.emit('room:joined', {
      roomId,
      messages: []
    });

    const sysMsg = createSystemMessage(`📢 频道 "${name}" 已由 ${user.username} 创建`, roomId);
    messages.get(roomId).push(sysMsg);
    io.to(roomId).emit('message:new', sysMsg);
  });

  // 加入频道
  socket.on('room:join', (data) => {
    const { roomId } = data;
    if (!rooms.has(roomId)) return;

    socket.join(roomId);
    const roomMsgs = (messages.get(roomId) || []).slice(-50);

    socket.emit('room:joined', {
      roomId,
      messages: roomMsgs
    });
  });

  // 输入状态指示
  socket.on('typing:start', (data) => {
    const user = users.get(socket.id);
    if (!user) return;

    if (data.to) {
      io.to(data.to).emit('typing:update', { userId: user.id, username: user.username, isDM: true });
    } else if (data.roomId) {
      socket.to(data.roomId).emit('typing:update', { roomId: data.roomId, userId: user.id, username: user.username });
    }
  });

  socket.on('typing:stop', (data) => {
    const user = users.get(socket.id);
    if (!user) return;

    if (data.to) {
      io.to(data.to).emit('typing:stop', { userId: user.id });
    } else if (data.roomId) {
      socket.to(data.roomId).emit('typing:stop', { roomId: data.roomId, userId: user.id });
    }
  });

  // 断开连接
  socket.on('disconnect', () => {
    const user = users.get(socket.id);
    if (user) {
      users.delete(socket.id);
      io.emit('user:list', Array.from(users.values()));

      const sysMsg = createSystemMessage(`👋 ${user.username} 离开了聊天`, 'lobby');
      const lobbyMsgs = messages.get('lobby');
      if (lobbyMsgs) lobbyMsgs.push(sysMsg);
      io.to('lobby').emit('message:new', sysMsg);
    }
  });
});

// 获取局域网 IP
function getNetworkIps() {
  const nets = os.networkInterfaces();
  const results = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        results.push(net.address);
      }
    }
  }
  return results;
}

// 自动切换端口启动
function startServer(port) {
  server.listen(port, () => {
    const ips = getNetworkIps();
    console.log('\n=============================================');
    console.log('   🚀 DesktopChat Server is Running!');
    console.log('=============================================\n');
    console.log(`> Local: http://localhost:${port}`);
    if (ips.length > 0) {
      console.log('> Network (for LAN/Mobile access):');
      ips.forEach(ip => console.log(`  http://${ip}:${port}`));
    }
    console.log('\n=============================================\n');
  }).on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      startServer(port + 1);
    } else {
      console.error('❌ Server startup error:', err);
    }
  });
}

startServer(PORT);
