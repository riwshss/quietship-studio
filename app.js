// QuietShip Studio — Portfolio Hub Interactions
(function () {
  const copyBtn = document.getElementById('copyBriefBtn');
  const briefText = document.getElementById('briefTemplate');

  if (copyBtn && briefText) {
    copyBtn.addEventListener('click', async () => {
      const content = briefText.textContent.trim();
      try {
        await navigator.clipboard.writeText(content);
        const original = copyBtn.textContent;
        copyBtn.textContent = 'Copied!';
        setTimeout(() => {
          copyBtn.textContent = original;
        }, 1800);
      } catch (_err) {
        // Fallback for file:// or restricted clipboard contexts
        const textarea = document.createElement('textarea');
        textarea.value = content;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        const original = copyBtn.textContent;
        copyBtn.textContent = 'Copied!';
        setTimeout(() => {
          copyBtn.textContent = original;
        }, 1800);
      }
    });
  }
})();
