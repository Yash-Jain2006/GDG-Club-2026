// Applies the saved theme before the first paint so a dark-mode visitor never sees a light flash.
(function () {
  try {
    if (localStorage.getItem('tv-theme') === 'dark') {
      document.documentElement.classList.add('dark');
    }
  } catch (error) {
    /* storage unavailable: stay on the light theme */
  }
})();
