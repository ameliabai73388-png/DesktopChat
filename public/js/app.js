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
    bindLoginEvents();
    bindChatEvents();
    bindModalEvents();
    bindMobileEvents();
  }

  function bindLoginEvents() {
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

    const loginBtn = document.getElementById('login-btn');
    if (loginBtn) loginBtn.addEventListener('click', handleLogin);
    
    const usernameInput = document.getElementById('username-input');
    if (usernameInput) {
      usernameInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleLogin();
      });
    }
  }

  function handleLogin() {
    const usernameInput = document.getElementById('username-input');
    const username = usernameInput ? usernameInput.value.trim() : '';
    if (!username) {
      alert('请输入昵称');
      if (usernameInput) usernameInput.focus();
      return;
    }
    const selectedAvatar = document.querySelector('.avatar-option.selected');
    const avatar = selectedAvatar ? selectedAvatar.dataset.color : '#6c5ce7';

    ChatSocket.connect();
    setupSocketHandlers();
    ChatSocket.join(username, avatar);
  }

  function setupSocketHandlers() {
    ChatSocket.on('user:joined', (data) => {
      state.user = data.user;
      state.rooms = data.rooms;
      
      const myUsername = document.getElementById('my-username');
      if (myUsername) myUsername.textContent = state.user.username;
      
      const myAvatar = document.getElementById('my-avatar');
      if (myAvatar) {
        myAvatar.style.background = state.user.avatar;
        myAvatar.textContent = state.user.username[0].toUpperCase();
      }
      
      UI.showPage('chat-page');
      UI.renderChannelList(state.rooms, state.currentRoom);
      UI.renderMessages(data.messages, state.user.id);
      UI.updateChatHeader('🏠 聊天大厅', '欢迎来到 DesktopChat！');
    });

    ChatSocket.on('user:list', (users) => {
      state.users = users;
      UI.renderUserList(users, state.user.id);
      updateDMList();
    });

    ChatSocket.on('message:new', (message) => {
      if (state.currentRoom && message.roomId === state.currentRoom) {
        UI.renderMessage(message, state.user.id);
      } else if (message.roomId) {
        state.unreadRooms[message.roomId] = (state.unreadRooms[message.roomId] || 0) + 1;
        updateUnreadBadges();
      }
      if (message.from !== 'system' && message.from.id !== state.user.id) {
        UI.playSound();
      }
    });

    ChatSocket.on('message:private:new', (message) => {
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
      UI.renderMessages(data.messages, state.user.id);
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
    if (userId === state.user.id) return;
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
