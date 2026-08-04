const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const os = require('os');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
  }
});

const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 持久化用户账号文件
const DB_FILE = path.join(__dirname, 'users_db.json');
let registeredUsers = {}; // username -> { username, password, avatar, createdAt }

function loadUsersDB() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const data = fs.readFileSync(DB_FILE, 'utf8');
      registeredUsers = JSON.parse(data);
      console.log(`📚 已从数据库加载 ${Object.keys(registeredUsers).length} 个注册账号`);
    }
  } catch (e) {
    console.error('加载账号数据库失败:', e);
    registeredUsers = {};
  }
}

function saveUsersDB() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(registeredUsers, null, 2), 'utf8');
  } catch (e) {
    console.error('保存账号数据库失败:', e);
  }
}

loadUsersDB();

// 内存活动状态数据结构
const activeSockets = new Map();   // socketId → UserObj
const onlineUsersMap = new Map();  // username → UserObj
const rooms = new Map();           // roomId → RoomObj  
const messages = new Map();        // roomId → MessageObj[]
const privateMessages = new Map(); // chatKey → MessageObj[]

const generateId = () => Date.now().toString(36) + Math.random().toString(36).substring(2, 7);

const getChatKey = (id1, id2) => [id1, id2].sort().join('-');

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

  // 1. 用户注册
  socket.on('auth:register', (data) => {
    const { username, password, avatar } = data;
    if (!username || !password) {
      return socket.emit('auth:register:res', { success: false, message: '账号和密码不能为空' });
    }
    if (username.length < 2 || username.length > 20) {
      return socket.emit('auth:register:res', { success: false, message: '账号长度须在 2-20 位字符之间' });
    }
    if (registeredUsers[username]) {
      return socket.emit('auth:register:res', { success: false, message: '该账号名称已被注册，请直接登录或换一个昵称' });
    }

    const newUser = {
      username,
      password, // 实际项目中可用 bcrypt 加密，此处进行强对比验证
      avatar: avatar || '#6c5ce7',
      createdAt: new Date().toISOString()
    };

    registeredUsers[username] = newUser;
    saveUsersDB();

    console.log(`✨ 新用户注册成功: ${username}`);
    socket.emit('auth:register:res', { success: true, message: '注册成功，请使用新账号登录！' });
  });

  // 2. 用户登录
  socket.on('auth:login', (data) => {
    const { username, password } = data;
    if (!username || !password) {
      return socket.emit('auth:login:res', { success: false, message: '请输入账号和密码' });
    }

    const regUser = registeredUsers[username];
    if (!regUser) {
      return socket.emit('auth:login:res', { success: false, message: '账号不存在，请先点击注册' });
    }

    if (regUser.password !== password) {
      return socket.emit('auth:login:res', { success: false, message: '密码错误，请重新输入' });
    }

    // 检查是否已经在其他地方在线（强踢离线或覆盖）
    const userObj = {
      id: socket.id,
      username: regUser.username,
      avatar: regUser.avatar,
      status: 'online',
      joinedAt: new Date().toISOString()
    };

    activeSockets.set(socket.id, userObj);
    onlineUsersMap.set(username, userObj);
    socket.join('lobby');

    // 发送登录成功初始化数据
    const lobbyMessages = (messages.get('lobby') || []).slice(-50);
    socket.emit('auth:login:res', {
      success: true,
      user: userObj,
      rooms: Array.from(rooms.values()),
      messages: lobbyMessages
    });

    // 广播在线列表
    io.emit('user:list', Array.from(activeSockets.values()));

    // 广播系统进入消息
    const sysMsg = createSystemMessage(`🎉 ${username} 登录加入了聊天`, 'lobby');
    const lobbyMsgs = messages.get('lobby') || [];
    lobbyMsgs.push(sysMsg);
    io.to('lobby').emit('message:new', sysMsg);

    console.log(`👤 用户登录成功: ${username} (${socket.id})`);
  });

  // 3. 用户注销 / 退出登录
  socket.on('auth:logout', () => {
    const user = activeSockets.get(socket.id);
    if (user) {
      activeSockets.delete(socket.id);
      onlineUsersMap.delete(user.username);
      socket.leave('lobby');

      io.emit('user:list', Array.from(activeSockets.values()));

      const sysMsg = createSystemMessage(`👋 ${user.username} 注销退出了聊天`, 'lobby');
      const lobbyMsgs = messages.get('lobby');
      if (lobbyMsgs) lobbyMsgs.push(sysMsg);
      io.to('lobby').emit('message:new', sysMsg);

      console.log(`👋 用户注销: ${user.username}`);
      socket.emit('auth:logout:res', { success: true });
    }
  });

  // 发送房间消息
  socket.on('message:send', (data) => {
    const user = activeSockets.get(socket.id);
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
    const sender = activeSockets.get(socket.id);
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
    const user = activeSockets.get(socket.id);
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
    const user = activeSockets.get(socket.id);
    if (!user) return;

    if (data.to) {
      io.to(data.to).emit('typing:update', { userId: user.id, username: user.username, isDM: true });
    } else if (data.roomId) {
      socket.to(data.roomId).emit('typing:update', { roomId: data.roomId, userId: user.id, username: user.username });
    }
  });

  socket.on('typing:stop', (data) => {
    const user = activeSockets.get(socket.id);
    if (!user) return;

    if (data.to) {
      io.to(data.to).emit('typing:stop', { userId: user.id });
    } else if (data.roomId) {
      socket.to(data.roomId).emit('typing:stop', { roomId: data.roomId, userId: user.id });
    }
  });

  // 断开连接
  socket.on('disconnect', () => {
    const user = activeSockets.get(socket.id);
    if (user) {
      activeSockets.delete(socket.id);
      onlineUsersMap.delete(user.username);
      io.emit('user:list', Array.from(activeSockets.values()));

      const sysMsg = createSystemMessage(`👋 ${user.username} 离开了聊天`, 'lobby');
      const lobbyMsgs = messages.get('lobby');
      if (lobbyMsgs) lobbyMsgs.push(sysMsg);
      io.to('lobby').emit('message:new', sysMsg);
    }
  });
});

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

function startServer(port) {
  server.listen(port, () => {
    const ips = getNetworkIps();
    console.log('\n=============================================');
    console.log('   🚀 DesktopChat Server is Running!');
    console.log('=============================================\n');
    console.log(`> Local: http://localhost:${port}`);
    if (ips.length > 0) {
      ips.forEach(ip => console.log(`> LAN: http://${ip}:${port}`));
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
