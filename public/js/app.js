window.App = (function() {
  const state = {
    user: null,
    currentRoom: 'lobby',
    currentDM: null,
    rooms: [],
    users: [],
    dmConversations: {},
    unreadRooms: {},
    typingTimers: {}
  };

  function init() {
    UI.init();
    bindAuthEvents();
    bindChatEvents();
    bindModalEvents();
    bindMobileEvents();

    // 自动建立 Socket 连接
    ChatSocket.connect();
    setupSocketHandlers();
  }

  function showAlert(msg, type = 'error') {
    const alertEl = document.getElementById('auth-alert');
    if (!alertEl) return;
    alertEl.textContent = msg;
    alertEl.className = `auth-alert ${type}`;
    alertEl.style.display = 'block';
  }

  function hideAlert() {
    const alertEl = document.getElementById('auth-alert');
    if (alertEl) alertEl.style.display = 'none';
  }

  function bindAuthEvents() {
    // 选项卡切换 (登录 / 注册)
    const tabLoginBtn = document.getElementById('tab-login-btn');
    const tabRegBtn = document.getElementById('tab-register-btn');
    const loginForm = document.getElementById('login-form');
    const regForm = document.getElementById('register-form');

    if (tabLoginBtn && tabRegBtn) {
      tabLoginBtn.addEventListener('click', () => {
        tabLoginBtn.classList.add('active');
        tabRegBtn.classList.remove('active');
        if (loginForm) loginForm.style.display = 'block';
        if (regForm) regForm.style.display = 'none';
        hideAlert();
      });

      tabRegBtn.addEventListener('click', () => {
        tabRegBtn.classList.add('active');
        tabLoginBtn.classList.remove('active');
        if (regForm) regForm.style.display = 'block';
        if (loginForm) loginForm.style.display = 'none';
        hideAlert();
      });
    }

    // 头像选择
    const avatarSelector = document.getElementById('avatar-selector');
    if (avatarSelector) {
      avatarSelector.addEventListener('click', (e) => {
        const option = e.target.closest('.avatar-option');
        if (option) {
          document.querySelectorAll('.avatar-option').forEach(o => o.classList.remove('selected'));
          option.classList.add('selected');
        }
      });
    }

    // 提交登录
    if (loginForm) {
      loginForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const username = document.getElementById('login-username').value.trim();
        const password = document.getElementById('login-password').value;

        if (!username || !password) {
          return showAlert('请输入账号和密码', 'error');
        }
        hideAlert();
        ChatSocket.login(username, password);
      });
    }

    // 提交注册
    if (regForm) {
      regForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const username = document.getElementById('reg-username').value.trim();
        const password = document.getElementById('reg-password').value;
        const confirmPassword = document.getElementById('reg-confirm-password').value;
        
        if (!username || !password) {
          return showAlert('请完整填写注册信息', 'error');
        }
        if (password !== confirmPassword) {
          return showAlert('两次输入的密码不一致，请重新输入', 'error');
        }

        const selectedAvatar = document.querySelector('.avatar-option.selected');
        const avatar = selectedAvatar ? selectedAvatar.dataset.color : '#6c5ce7';

        hideAlert();
        ChatSocket.register(username, password, avatar);
      });
    }

    // 注销 / 退出登录按钮
    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => {
        if (confirm('确定要注销并退出当前账号吗？')) {
          ChatSocket.logout();
        }
      });
    }
  }

  function setupSocketHandlers() {
    // 注册回调响应
    ChatSocket.on('auth:register:res', (res) => {
      if (res.success) {
        showAlert(res.message, 'success');
        // 自动填入登录账号并切换到登录面板
        const loginUsernameInput = document.getElementById('login-username');
        const regUsernameInput = document.getElementById('reg-username');
        if (loginUsernameInput && regUsernameInput) {
          loginUsernameInput.value = regUsernameInput.value;
        }
        setTimeout(() => {
          const tabLoginBtn = document.getElementById('tab-login-btn');
          if (tabLoginBtn) tabLoginBtn.click();
        }, 1200);
      } else {
        showAlert(res.message, 'error');
      }
    });

    // 登录回调响应
    ChatSocket.on('auth:login:res', (res) => {
      if (res.success) {
        state.user = res.user;
        state.rooms = res.rooms;

        const myUsername = document.getElementById('my-username');
        if (myUsername) myUsername.textContent = state.user.username;

        const myAvatar = document.getElementById('my-avatar');
        if (myAvatar) {
          myAvatar.style.background = state.user.avatar;
          myAvatar.textContent = state.user.username[0].toUpperCase();
        }

        UI.showPage('chat-page');
        UI.renderChannelList(state.rooms, state.currentRoom);
        UI.renderMessages(res.messages, state.user.id);
        UI.updateChatHeader('🏠 聊天大厅', '欢迎来到 DesktopChat！');
      } else {
        showAlert(res.message, 'error');
      }
    });

    // 注销回调响应
    ChatSocket.on('auth:logout:res', (res) => {
      if (res.success) {
        state.user = null;
        state.currentRoom = 'lobby';
        state.currentDM = null;
        state.dmConversations = {};
        
        // 清空密码输入框并返回登录页面
        const loginPasswordInput = document.getElementById('login-password');
        if (loginPasswordInput) loginPasswordInput.value = '';

        UI.showPage('login-page');
        showAlert('已成功注销退出', 'success');
      }
    });

    ChatSocket.on('user:list', (users) => {
      state.users = users;
      if (state.user) {
        UI.renderUserList(users, state.user.id);
        updateDMList();
      }
    });

    ChatSocket.on('message:new', (message) => {
      if (state.currentRoom && message.roomId === state.currentRoom) {
        UI.renderMessage(message, state.user ? state.user.id : null);
      } else if (message.roomId) {
        state.unreadRooms[message.roomId] = (state.unreadRooms[message.roomId] || 0) + 1;
        updateUnreadBadges();
      }
      if (state.user && message.from !== 'system' && message.from.id !== state.user.id) {
        UI.playSound();
      }
    });

    ChatSocket.on('message:private:new', (message) => {
      if (!state.user) return;
      const partnerId = message.from.id === state.user.id ? message.to : message.from.id;
      const partnerUser = state.users.find(u => u.id === partnerId);
      
      if (!state.dmConversations[partnerId]) {
        state.dmConversations[partnerId] = {
          userId: partnerId,
          username: partnerUser ? partnerUser.username : (message.from.id === state.user.id ? '' : message.from.username),
          avatar: partnerUser ? partnerUser.avatar : (message.from.id === state.user.id ? '' : message.from.avatar),
          messages: [],
          unread: 0
        };
      }
      state.dmConversations[partnerId].messages.push(message);
      
      if (state.currentDM === partnerId) {
        UI.renderMessage(message, state.user.id);
      } else {
        state.dmConversations[partnerId].unread++;
        if (message.from.id !== state.user.id) {
          UI.playSound();
        }
      }
      updateDMList();
    });

    ChatSocket.on('room:created', (room) => {
      state.rooms.push(room);
      UI.renderChannelList(state.rooms, state.currentRoom);
    });

    ChatSocket.on('room:joined', (data) => {
      state.currentRoom = data.roomId;
      state.currentDM = null;
      state.unreadRooms[data.roomId] = 0;
      UI.renderMessages(data.messages, state.user ? state.user.id : null);
      UI.setActiveChannel(data.roomId);
      updateUnreadBadges();
      const room = state.rooms.find(r => r.id === data.roomId);
      if (room) {
        UI.updateChatHeader(room.name, room.description);
      }
    });

    ChatSocket.on('typing:update', (data) => {
      if (data.isDM) {
        if (state.currentDM === data.userId) UI.showTyping(data.username);
      } else if (state.currentRoom === data.roomId) {
        UI.showTyping(data.username);
      }
      const key = data.userId;
      if (state.typingTimers[key]) clearTimeout(state.typingTimers[key]);
      state.typingTimers[key] = setTimeout(() => {
        UI.hideTyping();
        delete state.typingTimers[key];
      }, 3000);
    });

    ChatSocket.on('typing:stop', () => UI.hideTyping());
  }

  function bindChatEvents() {
    const sendMessage = () => {
      const input = document.getElementById('message-input');
      if (!input) return;
      const content = input.value.trim();
      if (!content) return;

      if (state.currentDM) {
        ChatSocket.sendPrivate(state.currentDM, content, 'text');
      } else if (state.currentRoom) {
        ChatSocket.sendMessage(state.currentRoom, content, 'text');
      }
      input.value = '';
    };

    const sendBtn = document.getElementById('send-btn');
    if (sendBtn) sendBtn.addEventListener('click', sendMessage);
    
    const messageInput = document.getElementById('message-input');
    if (messageInput) {
      messageInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') sendMessage();
      });
    }

    const channelList = document.getElementById('channel-list');
    if (channelList) {
      channelList.addEventListener('click', (e) => {
        const item = e.target.closest('.channel-item');
        if (item) {
          const roomId = item.dataset.roomId;
          if (roomId !== state.currentRoom) ChatSocket.joinRoom(roomId);
        }
      });
    }

    const dmList = document.getElementById('dm-list');
    if (dmList) {
      dmList.addEventListener('click', (e) => {
        const item = e.target.closest('.dm-item');
        if (item) openDM(item.dataset.userId);
      });
    }

    const onlineUsers = document.getElementById('online-users');
    if (onlineUsers) {
      onlineUsers.addEventListener('click', (e) => {
        const item = e.target.closest('.member-item');
        if (item) openDM(item.dataset.userId);
      });
    }

    const emojiBtn = document.getElementById('emoji-btn');
    if (emojiBtn) {
      emojiBtn.addEventListener('click', () => {
        const picker = document.getElementById('emoji-picker');
        if (!picker) return;
        const isVisible = picker.style.display !== 'none';
        picker.style.display = isVisible ? 'none' : 'block';
        if (!isVisible) {
          EmojiPicker.render('emoji-picker');
          EmojiPicker.onSelect((emoji) => {
            const input = document.getElementById('message-input');
            if (input) {
              input.value += emoji;
              input.focus();
            }
          });
        }
      });
    }

    const fileBtn = document.getElementById('file-btn');
    if (fileBtn) {
      fileBtn.addEventListener('click', () => {
        const fileInput = document.getElementById('file-input');
        if (fileInput) fileInput.click();
      });
    }

    const fileInput = document.getElementById('file-input');
    if (fileInput) {
      fileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const type = file.type.startsWith('image/') ? 'image' : 'file';
          if (state.currentDM) {
            ChatSocket.sendPrivate(state.currentDM, reader.result, type, file.name);
          } else if (state.currentRoom) {
            ChatSocket.sendMessage(state.currentRoom, reader.result, type, file.name);
          }
        };
        reader.readAsDataURL(file);
        e.target.value = '';
      });
    }
  }

  function openDM(userId) {
    if (!state.user || userId === state.user.id) return;
    const user = state.users.find(u => u.id === userId);
    if (!user) return;

    state.currentDM = userId;
    state.currentRoom = null;

    if (!state.dmConversations[userId]) {
      state.dmConversations[userId] = {
        userId: userId,
        username: user.username,
        avatar: user.avatar,
        messages: [],
        unread: 0
      };
    }

    state.dmConversations[userId].unread = 0;

    UI.setActiveDM(userId);
    UI.updateChatHeader(`💬 ${user.username}`, '私聊对话');
    UI.renderMessages(state.dmConversations[userId].messages, state.user.id);
    updateDMList();
  }

  function updateDMList() {
    const dmList = Object.values(state.dmConversations).map(dm => ({
      userId: dm.userId,
      username: dm.username,
      avatar: dm.avatar,
      unread: dm.unread
    }));
    UI.renderDMList(dmList, state.currentDM);
  }

  function updateUnreadBadges() {
    Object.entries(state.unreadRooms).forEach(([roomId, count]) => {
      const badge = document.querySelector(`.channel-item[data-room-id="${roomId}"] .unread-badge`);
      if (badge) {
        if (count > 0) {
          badge.textContent = count;
          badge.style.display = 'flex';
        } else {
          badge.style.display = 'none';
        }
      }
    });
  }

  function bindModalEvents() {
    const createRoomBtn = document.getElementById('create-room-btn');
    if (createRoomBtn) createRoomBtn.addEventListener('click', () => UI.showModal('room-modal'));

    const roomModalClose = document.getElementById('room-modal-close');
    if (roomModalClose) roomModalClose.addEventListener('click', () => UI.hideModal('room-modal'));

    const roomModalCancel = document.getElementById('room-modal-cancel');
    if (roomModalCancel) roomModalCancel.addEventListener('click', () => UI.hideModal('room-modal'));

    const roomModalCreate = document.getElementById('room-modal-create');
    if (roomModalCreate) {
      roomModalCreate.addEventListener('click', () => {
        const nameInput = document.getElementById('room-name-input');
        const descInput = document.getElementById('room-desc-input');
        const name = nameInput ? nameInput.value.trim() : '';
        const desc = descInput ? descInput.value.trim() : '';
        
        if (!name) return;
        ChatSocket.createRoom(name, desc || '暂无描述');
        UI.hideModal('room-modal');
        if (nameInput) nameInput.value = '';
        if (descInput) descInput.value = '';
      });
    }
  }

  function bindMobileEvents() {
    const sidebarToggle = document.getElementById('mobile-sidebar-toggle');
    const sidebarClose = document.getElementById('mobile-sidebar-close');
    if (sidebarToggle) {
      sidebarToggle.addEventListener('click', () => {
        const sidebar = document.getElementById('sidebar');
        if (sidebar) sidebar.classList.toggle('open');
      });
    }
    if (sidebarClose) {
      sidebarClose.addEventListener('click', () => {
        const sidebar = document.getElementById('sidebar');
        if (sidebar) sidebar.classList.remove('open');
      });
    }
  }

  document.addEventListener('DOMContentLoaded', () => init());

  return { init, state };
})();
