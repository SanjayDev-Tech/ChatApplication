const COLORS = ['#ef4444','#f97316','#eab308','#22c55e','#14b8a6','#3b82f6','#8b5cf6','#ec4899'];
const REACTION_EMOJIS = ['👍','❤️','😂','😮','😢','🔥'];

let myName   = '';
let myEmoji  = '🦊';
let myColor  = '';
let myRoom   = 'general';
let ws       = null;
let users    = {};
let typingTimer = null;

// DOM refs
const joinModal      = new bootstrap.Modal(document.getElementById('joinModal'));
const usernameInput  = document.getElementById('username-input');
const roomSelect     = document.getElementById('room-select');
const avatarPicker   = document.getElementById('avatar-picker');
const joinBtn        = document.getElementById('join-btn');
const joinError      = document.getElementById('join-error');
const messagesEl     = document.getElementById('messages');
const msgInput       = document.getElementById('msg-input');
const sendBtn        = document.getElementById('send-btn');
const wsBadge        = document.getElementById('ws-badge');
const usersList      = document.getElementById('users-list');
const onlineCount    = document.getElementById('online-count');
const typingEl       = document.getElementById('typing-indicator');
const headerRoom     = document.getElementById('header-room');
const headerSub      = document.getElementById('header-sub');

joinModal.show();

// Avatar picker
avatarPicker.querySelectorAll('.avatar-opt').forEach(opt => {
  opt.addEventListener('click', () => {
    avatarPicker.querySelectorAll('.avatar-opt').forEach(o => o.classList.remove('selected'));
    opt.classList.add('selected');
    myEmoji = opt.dataset.emoji;
  });
});

// Join button
joinBtn.addEventListener('click', () => {
  const name = usernameInput.value.trim();
  if (!name) { joinError.style.display = 'block'; return; }
  joinError.style.display = 'none';
  myName  = name;
  myRoom  = roomSelect.value;
  myColor = COLORS[Math.floor(Math.random() * COLORS.length)];
  joinModal.hide();
  setActiveRoom(myRoom);
  connectWS();
});

usernameInput.addEventListener('keydown', e => { if (e.key === 'Enter') joinBtn.click(); });

// Room switching (sidebar)
document.querySelectorAll('.room-item').forEach(item => {
  item.addEventListener('click', () => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const newRoom = item.dataset.room;
    if (newRoom === myRoom) return;
    myRoom = newRoom;
    setActiveRoom(newRoom);
    messagesEl.innerHTML = '';
    users = {};
    renderSidebar();
    // Reconnect to new room
    ws.close();
    setTimeout(connectWS, 300);
  });
});

function setActiveRoom(room) {
  document.querySelectorAll('.room-item').forEach(r => {
    r.classList.toggle('active', r.dataset.room === room);
  });
  headerRoom.textContent = '# ' + room;
}

// WebSocket status
function setWsBadge(state) {
  wsBadge.className = state;
  wsBadge.id = 'ws-badge';
  wsBadge.textContent = { connected: 'Connected', disconnected: 'Disconnected', connecting: 'Connecting...' }[state];
}

// Connect WebSocket
function connectWS() {
  setWsBadge('connecting');
  try {
    ws = new WebSocket('ws://localhost:8000/message');

    ws.onopen = () => {
      setWsBadge('connected');
      msgInput.disabled = false;
      sendBtn.disabled  = false;
      msgInput.focus();
      ws.send(JSON.stringify({ type: 'join', room: myRoom, name: myName, emoji: myEmoji, color: myColor }));
    };

    ws.onmessage = (e) => {
      const data = JSON.parse(e.data);

      if (data.type === 'history') {
        messagesEl.innerHTML = '';
        data.messages.forEach(m => appendMessage(m.id, m.name, m.emoji, m.color, m.text, m.name === myName, m.reaction, m.time));
        appendSystem('--- Message history loaded ---');

      } else if (data.type === 'message') {
        appendMessage(data.id, data.name, data.emoji, data.color, data.text, data.name === myName, '', '');

      } else if (data.type === 'system') {
        appendSystem(data.text);

      } else if (data.type === 'users') {
        users = {};
        data.users.forEach(u => { users[u.name] = { emoji: u.emoji, color: u.color }; });
        renderSidebar();

      } else if (data.type === 'reaction') {
        updateReaction(data.msg_id, data.reaction);

      } else if (data.type === 'typing') {
        showTyping(data.name, data.emoji);
      }
    };

    ws.onclose = () => {
      setWsBadge('disconnected');
      msgInput.disabled = true;
      sendBtn.disabled  = true;
      appendSystem('Disconnected. Refresh to reconnect.');
    };

    ws.onerror = () => {
      setWsBadge('disconnected');
      appendSystem('⚠ Cannot connect to server.');
    };
  } catch(err) {
    appendSystem('⚠ Error: ' + err.message);
  }
}

// Send message
function sendMessage() {
  const text = msgInput.value.trim();
  if (!text || !ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ type: 'message', room: myRoom, name: myName, emoji: myEmoji, color: myColor, text }));
  msgInput.value = '';
}

sendBtn.addEventListener('click', sendMessage);
msgInput.addEventListener('keydown', e => { if (e.key === 'Enter') sendMessage(); });

// Typing indicator
msgInput.addEventListener('input', () => {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ type: 'typing', room: myRoom, name: myName, emoji: myEmoji }));
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => { typingEl.textContent = ''; }, 2000);
});

function showTyping(name, emoji) {
  if (name === myName) return;
  typingEl.textContent = `${emoji} ${name} is typing...`;
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => { typingEl.textContent = ''; }, 2000);
}

// Append chat message
function appendMessage(id, name, emoji, color, text, isOwn, reaction, time) {
  const group = document.createElement('div');
  group.className = 'msg-group' + (isOwn ? ' own' : '');
  if (id) group.dataset.msgId = id;

  const timeStr = time ? new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : getTime();

  group.innerHTML = `
    <div class="msg-meta">
      <span class="msg-author" style="color:${color}">${emoji} ${name}</span>
      <span class="msg-time">${timeStr}</span>
    </div>
    <div class="msg-bubble-wrap">
      <div class="msg-bubble${isOwn ? ' own' : ''}">${escHtml(text)}</div>
      <span class="msg-reaction" title="React">😊</span>
    </div>
    ${reaction ? `<div class="msg-reaction-display">${reaction}</div>` : ''}
  `;

  // Reaction click
  group.querySelector('.msg-reaction').addEventListener('click', (e) => {
    e.stopPropagation();
    showEmojiPicker(group, id);
  });

  messagesEl.appendChild(group);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

// Emoji picker
function showEmojiPicker(group, msgId) {
  document.querySelectorAll('.emoji-picker').forEach(p => p.remove());
  const picker = document.createElement('div');
  picker.className = 'emoji-picker';
  REACTION_EMOJIS.forEach(em => {
    const span = document.createElement('span');
    span.textContent = em;
    span.addEventListener('click', () => {
      ws.send(JSON.stringify({ type: 'reaction', room: myRoom, msg_id: msgId, reaction: em }));
      updateReaction(msgId, em);
      picker.remove();
    });
    picker.appendChild(span);
  });
  group.appendChild(picker);
  setTimeout(() => document.addEventListener('click', () => picker.remove(), { once: true }), 100);
}

// Update reaction on message
function updateReaction(msgId, reaction) {
  const group = document.querySelector(`[data-msg-id="${msgId}"]`);
  if (!group) return;
  let rd = group.querySelector('.msg-reaction-display');
  if (!rd) {
    rd = document.createElement('div');
    rd.className = 'msg-reaction-display';
    group.appendChild(rd);
  }
  rd.textContent = reaction;
}

function appendSystem(text) {
  const div = document.createElement('div');
  div.className = 'msg-system';
  div.textContent = text;
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function renderSidebar() {
  usersList.innerHTML = '';
  const names = Object.keys(users);
  onlineCount.textContent = names.length;
  headerSub.textContent = names.length + ' online';
  names.forEach(name => {
    const u = users[name];
    const item = document.createElement('div');
    item.className = 'user-item';
    item.innerHTML = `
      <div class="u-avatar">${u.emoji}<span class="u-dot"></span></div>
      <span class="u-name">${name}${name === myName ? ' (you)' : ''}</span>
    `;
    usersList.appendChild(item);
  });
}

function getTime() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function escHtml(text) {
  return text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}