(() => {
  const root = document.documentElement;

  window.addEventListener(
    'scroll',
    () => {
      const scrollableHeight =
        document.body.scrollHeight -
        window.innerHeight;

      const y =
        scrollableHeight > 0
          ? window.scrollY / scrollableHeight
          : 0;

      root.style.setProperty(
        '--light-y',
        `${20 + y * 60}%`
      );
    },
    {
      passive: true
    }
  );
})();
