window.UI = (function() {
  function init() {}

  function showPage(pageId) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    const target = document.getElementById(pageId);
    if (target) target.classList.add('active');
  }

  function renderChannelList(rooms, activeRoomId) {
    const list = document.getElementById('channel-list');
    if (!list) return;
    list.innerHTML = '';

    rooms.forEach(room => {
      const item = document.createElement('div');
      item.className = `channel-item ${room.id === activeRoomId ? 'active' : ''}`;
      item.dataset.roomId = room.id;
      item.innerHTML = `
        <span>${room.name}</span>
        <span class="unread-badge" style="display:none">0</span>
      `;
      list.appendChild(item);
    });
  }

  function setActiveChannel(roomId) {
    document.querySelectorAll('.channel-item').forEach(el => {
      el.classList.toggle('active', el.dataset.roomId === roomId);
    });
    document.querySelectorAll('.dm-item').forEach(el => el.classList.remove('active'));
  }

  function renderDMList(dmList, activeUserId) {
    const list = document.getElementById('dm-list');
    if (!list) return;
    list.innerHTML = '';

    dmList.forEach(dm => {
      const item = document.createElement('div');
      item.className = `dm-item ${dm.userId === activeUserId ? 'active' : ''}`;
      item.dataset.userId = dm.userId;
      item.innerHTML = `
        <div style="display:flex; align-items:center; gap:0.5rem">
          <div class="user-avatar" style="width:24px; height:24px; font-size:0.75rem; background:${dm.avatar || '#6c5ce7'}">
            ${dm.username ? dm.username[0].toUpperCase() : 'U'}
          </div>
          <span>${dm.username}</span>
        </div>
        ${dm.unread > 0 ? `<span class="unread-badge">${dm.unread}</span>` : ''}
      `;
      list.appendChild(item);
    });
  }

  function setActiveDM(userId) {
    document.querySelectorAll('.dm-item').forEach(el => {
      el.classList.toggle('active', el.dataset.userId === userId);
    });
    document.querySelectorAll('.channel-item').forEach(el => el.classList.remove('active'));
  }

  function renderUserList(users, currentUserId) {
    const list = document.getElementById('online-users');
    const countEl = document.getElementById('online-count');
    if (!list) return;

    list.innerHTML = '';
    if (countEl) countEl.textContent = users.length;

    users.forEach(user => {
      const item = document.createElement('div');
      item.className = 'member-item';
      item.dataset.userId = user.id;
      item.innerHTML = `
        <div class="user-avatar" style="width:32px; height:32px; font-size:0.85rem; background:${user.avatar}">
          ${user.username[0].toUpperCase()}
        </div>
        <span style="font-size:0.9rem">${user.username} ${user.id === currentUserId ? '(你)' : ''}</span>
      `;
      list.appendChild(item);
    });
  }

  function updateChatHeader(title, desc) {
    const titleEl = document.getElementById('current-room-name');
    const descEl = document.getElementById('current-room-desc');
    if (titleEl) titleEl.textContent = title;
    if (descEl) descEl.textContent = desc;
  }

  function renderMessages(messages, currentUserId) {
    const list = document.getElementById('message-list');
    if (!list) return;
    list.innerHTML = '';
    messages.forEach(msg => renderMessage(msg, currentUserId));
    scrollToBottom();
  }

  function renderMessage(msg, currentUserId) {
    const list = document.getElementById('message-list');
    if (!list) return;

    const isOwn = msg.from && msg.from.id === currentUserId;
    const msgEl = document.createElement('div');

    if (msg.type === 'system') {
      msgEl.className = 'msg system';
      msgEl.innerHTML = `<div class="msg-bubble">${msg.content}</div>`;
    } else {
      msgEl.className = `msg ${isOwn ? 'own' : ''}`;
      const timeStr = new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      let contentHtml = '';
      if (msg.type === 'image') {
        contentHtml = `<img src="${msg.content}" class="msg-img" alt="图片">`;
      } else if (msg.type === 'file') {
        contentHtml = `<a href="${msg.content}" download="${msg.fileName || 'file'}" style="color:var(--accent-primary)">📎 下载文件: ${msg.fileName || '文件'}</a>`;
      } else {
        contentHtml = escapeHtml(msg.content);
      }

      msgEl.innerHTML = `
        <div class="msg-avatar" style="background:${msg.from.avatar}">${msg.from.username[0].toUpperCase()}</div>
        <div class="msg-body">
          <div class="msg-header">
            <span>${msg.from.username}</span>
            <span>${timeStr}</span>
          </div>
          <div class="msg-bubble">${contentHtml}</div>
        </div>
      `;
    }

    list.appendChild(msgEl);
    scrollToBottom();
  }

  function scrollToBottom() {
    const list = document.getElementById('message-list');
    if (list) list.scrollTop = list.scrollHeight;
  }

  function showTyping(username) {
    const indicator = document.getElementById('typing-indicator');
    if (!indicator) return;
    const textEl = indicator.querySelector('.typing-text');
    if (textEl) textEl.textContent = `${username} 正在输入...`;
    indicator.style.display = 'flex';
  }

  function hideTyping() {
    const indicator = document.getElementById('typing-indicator');
    if (indicator) indicator.style.display = 'none';
  }

  function showModal(id) {
    const modal = document.getElementById(id);
    if (modal) modal.style.display = 'flex';
  }

  function hideModal(id) {
    const modal = document.getElementById(id);
    if (modal) modal.style.display = 'none';
  }

  function showNotification(text, type = 'info') {
    console.log(`[Notification - ${type}] ${text}`);
  }

  function playSound() {
    const sound = document.getElementById('notification-sound');
    if (sound) sound.play().catch(() => {});
  }

  function escapeHtml(str) {
    return str.replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m]));
  }

  return {
    init, showPage, renderChannelList, setActiveChannel,
    renderDMList, setActiveDM, renderUserList, updateChatHeader,
    renderMessages, renderMessage, showTyping, hideTyping,
    showModal, hideModal, showNotification, playSound
  };
})();
