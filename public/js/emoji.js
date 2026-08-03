window.EmojiPicker = (function() {
  const EMOJIS = [
    '😊', '😂', '🤣', '😍', '🥰', '😘', '😜', '😎',
    '🥳', '🤔', '😅', '🙄', '👍', '👎', '👏', '🙌',
    '❤️', '💖', '🔥', '✨', '🎉', '🚀', '💯', '💩'
  ];

  let onSelectCallback = null;

  function render(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;

    container.innerHTML = '';
    const grid = document.createElement('div');
    grid.className = 'emoji-grid';
    grid.style.cssText = 'display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; padding: 12px; background: #1e293b; border: 1px solid rgba(255,255,255,0.1); border-radius: 12px; position: absolute; bottom: 60px; left: 10px; z-index: 50; box-shadow: 0 10px 25px rgba(0,0,0,0.5);';

    EMOJIS.forEach(emoji => {
      const btn = document.createElement('button');
      btn.textContent = emoji;
      btn.style.cssText = 'font-size: 1.25rem; background: none; border: none; cursor: pointer; padding: 4px; border-radius: 6px; transition: transform 0.1s;';
      btn.addEventListener('mouseenter', () => btn.style.transform = 'scale(1.2)');
      btn.addEventListener('mouseleave', () => btn.style.transform = 'scale(1)');
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        if (onSelectCallback) onSelectCallback(emoji);
      });
      grid.appendChild(btn);
    });

    container.appendChild(grid);
  }

  function onSelect(cb) {
    onSelectCallback = cb;
  }

  return { render, onSelect };
})();
